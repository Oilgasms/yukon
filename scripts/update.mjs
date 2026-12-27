// Refreshes everything in data/ that the town reads: the three Google Sheets, Strava
// activities and the Letterboxd diary. Run by .github/workflows/update.yml twice a day.
// Each source is independent: if one fails, the others still update and the old file stays.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const DATA = new URL('../data/', import.meta.url);
const SHEETS = {
  'workouts.xlsx': '1ezfrNTfIvEWl_mphezu3zOHHLqCIJjRi4sE3gAHbHho',
  'bible.xlsx': '18H8UIzPnUcA-tuPPp8i17TbBM9CE_TSY3s4U0hl5XuA',
  'books.xlsx': '12y_x_81x0vXwEpqRJrU5eJaUcmWHCnVl7XMGSq_guTE',
};
const STRAVA_SINCE = '2026-06-22'; // the Monday Phase 2 began
const LETTERBOXD_USER = 'oilgasms';

// What each source did on the last run, saved as data/status.json (no secrets in it).
let failed = 0;
const status = { ran: new Date().toISOString() };
async function step(name, fn) {
  try { status[name] = await fn(); console.log(`${name}: ${status[name]}`); }
  catch (e) { failed++; status[name] = 'FAILED - ' + e.message; console.error(`${name}: ${status[name]}`); }
}

// Google Sheets: needs each sheet shared as "Anyone with the link can view".
async function sheets() {
  const done = [];
  for (const [out, id] of Object.entries(SHEETS)) {
    const res = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`);
    const type = res.headers.get('content-type') || '';
    if (!res.ok || !/spreadsheet|octet-stream/.test(type)) throw new Error(`${out} (${res.status} ${type.split(';')[0]}) - is it shared as "Anyone with the link"?`);
    await writeFile(new URL(out, DATA), Buffer.from(await res.arrayBuffer()));
    done.push(out);
  }
  return done.join(', ');
}

// Strava: an API app's client ID and secret (repository secrets). The first run swaps the
// one-time STRAVA_CODE for a refresh token; after that the token lives in state/strava-token,
// encrypted with the client secret, and is replaced whenever Strava issues a new one.
const TOKEN_FILE = new URL('../state/strava-token', import.meta.url);
function tokenKey(secret) { return createHash('sha256').update('yukon-strava:' + secret).digest(); }
async function readToken(secret, file = TOKEN_FILE) {
  try {
    const [iv, tag, data] = (await readFile(file, 'utf8')).trim().split('.').map((x) => Buffer.from(x, 'base64'));
    const d = createDecipheriv('aes-256-gcm', tokenKey(secret), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString('utf8');
  } catch { return ''; }
}
async function saveToken(secret, token, file = TOKEN_FILE) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', tokenKey(secret), iv);
  const data = Buffer.concat([c.update(token, 'utf8'), c.final()]);
  await mkdir(new URL('../state/', import.meta.url), { recursive: true });
  await writeFile(file, [iv, c.getAuthTag(), data].map((b) => b.toString('base64')).join('.') + '\n');
}
// n heights at even steps along the distance (or the samples, without distance), in whole metres.
function resample(alt, dist, n) {
  const out = [], D = dist && dist.length === alt.length ? dist : alt.map((_, i) => i), end = D[D.length - 1] || 1;
  for (let k = 0, j = 0; k < n; k++) {
    const at = end * k / (n - 1);
    while (j < D.length - 2 && D[j + 1] < at) j++;
    const span = D[j + 1] - D[j] || 1, u = Math.max(0, Math.min(1, (at - D[j]) / span));
    out.push(Math.round(alt[j] + (alt[j + 1] - alt[j]) * u));
  }
  return out;
}
async function strava() {
  const { STRAVA_CLIENT_ID: id, STRAVA_CLIENT_SECRET: secret, STRAVA_CODE: code } = process.env;
  if (!id || !secret) return `skipped (secrets missing: ${[!id && 'STRAVA_CLIENT_ID', !secret && 'STRAVA_CLIENT_SECRET'].filter(Boolean).join(', ')})`;
  const refresh = process.env.STRAVA_REFRESH_TOKEN || await readToken(secret);
  if (!refresh && !code) return 'skipped (add the STRAVA_CODE secret to connect)';
  const grant = refresh ? { grant_type: 'refresh_token', refresh_token: refresh } : { grant_type: 'authorization_code', code: code.replace(/^.*[?&]code=([^&]+).*$/, '$1') };
  const tok = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_id: id, client_secret: secret, ...grant }),
  }).then((r) => r.json());
  if (!tok.access_token) throw new Error((refresh ? 'token refresh' : 'connecting with STRAVA_CODE (codes expire fast: authorize again, update the secret, rerun)') + ' refused: ' + JSON.stringify(tok).slice(0, 200));
  if (tok.refresh_token && tok.refresh_token !== refresh) await saveToken(secret, tok.refresh_token);
  const after = Math.floor(new Date(STRAVA_SINCE + 'T00:00:00-07:00').getTime() / 1000);
  let acts = [];
  for (let page = 1; page <= 30; page++) {
    const res = await fetch(`https://www.strava.com/api/v3/athlete/activities?after=${after}&per_page=100&page=${page}`, { headers: { authorization: 'Bearer ' + tok.access_token } });
    if (!res.ok) throw new Error(`activities page ${page}: ${res.status}`);
    const batch = await res.json();
    acts = acts.concat(batch);
    if (batch.length < 100) break;
  }
  // Keep only what the town uses (no maps or GPS): the summary, plus a rough elevation profile
  // (about 18 heights in metres, evenly spaced along the distance) for anything that climbs.
  const old = {};
  try { for (const o of JSON.parse(await readFile(new URL('strava.json', DATA), 'utf8'))) if (o.id && o.profile) old[o.id] = o.profile; } catch {}
  const slim = acts
    .map((a) => ({ id: a.id, name: a.name, sport_type: a.sport_type || a.type, start_date_local: a.start_date_local, distance: a.distance, total_elevation_gain: a.total_elevation_gain, moving_time: a.moving_time, commute: !!a.commute, profile: old[a.id] }))
    .sort((a, b) => (a.start_date_local < b.start_date_local ? -1 : 1));
  // New profiles, newest first, a few dozen a run (Strava allows 100 requests every 15 minutes).
  const want = slim.filter((a) => !a.profile && a.id && a.distance >= 1500 && a.total_elevation_gain >= 10 && !a.commute).reverse().slice(0, 40);
  let got = 0;
  for (const a of want) {
    try {
      const res = await fetch(`https://www.strava.com/api/v3/activities/${a.id}/streams?keys=altitude,distance&key_by_type=true&series_type=distance&resolution=low`, { headers: { authorization: 'Bearer ' + tok.access_token } });
      if (res.status === 429) break; // rate limited: the rest wait for tomorrow
      if (!res.ok) continue;
      const st = await res.json(), alt = st.altitude && st.altitude.data, dist = st.distance && st.distance.data;
      if (!alt || alt.length < 4) { a.profile = []; continue; }
      a.profile = resample(alt, dist, 18); got++;
    } catch {}
  }
  await writeFile(new URL('strava.json', DATA), JSON.stringify(slim));
  return `${slim.length} activities, ${got} new elevation profiles`;
}

// Letterboxd: the public feed shows the last 50 diary entries, so new ones are added to
// films.js and old ones are kept.
// The review written with a diary entry: the feed's description, less the poster (entries with
// no review just say when it was watched).
function reviewOf(item) {
  const d = (item.match(/<description><!\[CDATA\[([\s\S]*?)\]\]><\/description>/) || [])[1] || '';
  const text = d.replace(/<p><img[^>]*\/?><\/p>/g, '').replace(/<br\s*\/?>/g, ' ').replace(/<\/p>\s*<p>/g, ' ').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&#0?39;|&apos;|&rsquo;/g, '\u2019').replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  return /^Watched on /i.test(text) ? '' : text.slice(0, 600);
}
async function letterboxd() {
  const xml = await fetch(`https://letterboxd.com/${LETTERBOXD_USER}/rss/`, { headers: { 'user-agent': 'Mozilla/5.0 (yukon-town updater)' } }).then((r) => {
    if (!r.ok) throw new Error('feed ' + r.status);
    return r.text();
  });
  const tag = (item, name) => {
    const m = item.match(new RegExp(`<letterboxd:${name}>([^<]*)</letterboxd:${name}>`));
    return m ? m[1].replace(/&amp;/g, '&').replace(/&#039;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>') : '';
  };
  const fresh = [];
  for (const item of xml.split('<item>').slice(1)) {
    const title = tag(item, 'filmTitle'), date = tag(item, 'watchedDate');
    if (!title || !date) continue; // lists and other non-diary posts
    const rating = parseFloat(tag(item, 'memberRating'));
    const poster = (item.match(/<img src="([^"]+)"/) || [])[1] || '';
    fresh.push([title, +tag(item, 'filmYear') || null, date, isNaN(rating) ? null : rating, tag(item, 'rewatch') === 'Yes' ? 1 : 0, poster.replace(/&amp;/g, '&'), reviewOf(item)]);
  }
  const path = new URL('films.js', DATA);
  let films = [];
  try { films = JSON.parse((await readFile(path, 'utf8')).replace(/^[^[]*/, '').replace(/;\s*$/, '')); } catch {}
  const key = (f) => f[0].toLowerCase() + '|' + f[2];
  const known = new Map(films.map((f) => [key(f), f]));
  let added = 0;
  for (const f of fresh) { if (!known.has(key(f))) added++; known.set(key(f), f); } // a changed rating (or a poster) replaces the old one
  films = [...known.values()].sort((a, b) => (a[2] < b[2] ? -1 : 1));
  await writeFile(path, 'window.SITE_FILMS = ' + JSON.stringify(films) + ';\n');
  return `${films.length} films (${added} new)`;
}

// Book lines: when a book is finished, Claude writes a few things the mice might say about it,
// saved in data/booklines.js (lines already there, including hand-written ones, are kept).
// Needs the ANTHROPIC_API_KEY repository secret; without it, this step just skips.
const BOOK_PROMPT = `You write dialogue for the mice in a cozy pixel town game. The player (a raccoon) just finished reading a book.
Write 5 short things a friendly, slightly old-fashioned mouse might say about this particular book: specific to its characters, places, plot, themes or author (no spoilers beyond what a reader who finished it knows). Where it fits, warmly respond to the player's own review.
Each line under 110 characters, lowercase except names, no emoji, the voice of a chatty village mouse ("dear", "love" now and then). Only say things you are confident are true of this book; if you don't know the book, write lines that respond to the title, author and review instead.`;
async function bookLines() {
  const path = new URL('booklines.js', DATA);
  let text = '', lines = {};
  try { text = await readFile(path, 'utf8'); lines = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch {}
  const csv = await fetch(`https://docs.google.com/spreadsheets/d/${SHEETS['books.xlsx']}/export?format=csv`).then((r) => {
    if (!r.ok) throw new Error('books sheet ' + r.status);
    return r.text();
  });
  // A small CSV reader: quoted fields, doubled quotes, commas and newlines inside quotes.
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (q) { if (c === '"' && csv[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && csv[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = (rows.shift() || []).map((h) => h.trim().toLowerCase());
  const col = (re) => head.findIndex((h) => re.test(h));
  const ti = col(/title/), au = col(/author/), rv = col(/review/), dt = col(/date|complete|finish/);
  const todo = rows.filter((r) => r[ti] && r[ti].trim() && (dt < 0 || (r[dt] || '').trim()) && !lines[r[ti].trim().toLowerCase()]);
  if (!todo.length) return `${Object.keys(lines).length} books (none new)`;
  if (!process.env.ANTHROPIC_API_KEY) return `${todo.length} new book(s) waiting - add the ANTHROPIC_API_KEY secret to write lines for them`;
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic();
  let added = 0;
  for (const r of todo.slice(0, 10)) {
    const title = r[ti].trim(), author = au >= 0 ? (r[au] || '').trim() : '', review = rv >= 0 ? (r[rv] || '').trim() : '';
    let res;
    try {
      res = await client.beta.messages.create({
        model: 'claude-opus-5-5',
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: {
          effort: 'medium',
          format: { type: 'json_schema', schema: { type: 'object', properties: { lines: { type: 'array', items: { type: 'string' } } }, required: ['lines'], additionalProperties: false } },
        },
        system: BOOK_PROMPT,
        messages: [{ role: 'user', content: `Title: ${title}\nAuthor: ${author || 'unknown'}\nThe player's review: ${review || '(none)'}` }],
      });
    } catch (e) { console.error(`book lines: ${title}: ${e.message}`); continue; } // try again next run
    if (res.stop_reason === 'refusal' || res.stop_reason === 'max_tokens') { console.error(`book lines: ${title}: stopped (${res.stop_reason})`); continue; }
    const out = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    try {
      const got = JSON.parse(out).lines.filter((l) => typeof l === 'string' && l.length > 4 && l.length < 160).slice(0, 6);
      if (got.length) { lines[title.toLowerCase()] = got; added++; }
    } catch { console.error(`book lines: ${title}: unreadable reply`); }
  }
  const header = '// Things the mice say about particular books, keyed by lower-case title. Written by hand for the\n// first few; scripts/update.mjs asks Claude for lines about any newly finished book.\n';
  await writeFile(path, header + 'window.BOOK_LINES = ' + JSON.stringify(lines, null, 2) + ';\n');
  return `${Object.keys(lines).length} books (${added} new)`;
}


// Covers: the book covers (from the reading log) and film posters (from Letterboxd), saved into
// data/covers/ so the town can draw them in 3D (outside sites rarely allow that directly), with a
// little index in data/covers.js. Images already saved are kept; new ones are fetched each run.
async function covers() {
  const dir = new URL('covers/', DATA);
  await mkdir(dir, { recursive: true });
  const idxPath = new URL('covers.js', DATA);
  let index = {};
  try { const t = await readFile(idxPath, 'utf8'); index = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch {}
  const want = [];
  // books: title and cover URL from the reading log
  const csv = await fetch(`https://docs.google.com/spreadsheets/d/${SHEETS['books.xlsx']}/export?format=csv`).then((r) => r.ok ? r.text() : '');
  const rows = [];
  { let row = [], cell = '', q = false;
    for (let i = 0; i < csv.length; i++) {
      const c = csv[i];
      if (q) { if (c === '"' && csv[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
      else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && csv[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); } }
  const head = (rows.shift() || []).map((h) => h.trim().toLowerCase());
  const ti = head.findIndex((h) => /title/.test(h)), ci = head.findIndex((h) => /cover/.test(h));
  if (ti >= 0 && ci >= 0) for (const r of rows) if (r[ti] && /^https?:/.test((r[ci] || '').trim())) want.push(['book:' + r[ti].trim().toLowerCase(), r[ci].trim()]);
  // films: the 30 most recent with a poster
  try {
    const films = JSON.parse((await readFile(new URL('films.js', DATA), 'utf8')).replace(/^[^[]*/, '').replace(/;\s*$/, ''));
    films.filter((f) => f[5]).slice(-30).forEach((f) => want.push(['film:' + f[0].toLowerCase() + '|' + (f[1] || ''), f[5]]));
  } catch {}
  let got = 0, failedN = 0;
  for (const [key, url] of want) {
    const name = createHash('sha1').update(url).digest('hex').slice(0, 16);
    if (index[key] && index[key].startsWith('data/covers/' + name)) continue;
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (yukon-town updater)' } });
      const type = (res.headers.get('content-type') || '').split(';')[0];
      if (!res.ok || !/^image\//.test(type)) throw new Error(res.status + ' ' + type);
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif' }[type] || 'jpg';
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 1500000) throw new Error('too big');
      await writeFile(new URL(name + '.' + ext, dir), buf);
      index[key] = 'data/covers/' + name + '.' + ext; got++;
    } catch (e) { failedN++; console.error(`covers: ${key}: ${e.message}`); }
  }
  await writeFile(idxPath, '// Saved book covers and film posters (scripts/update.mjs), keyed "book:<title>" or "film:<title>|<year>".\nwindow.COVERS = ' + JSON.stringify(index, null, 1) + ';\n');
  return `${Object.keys(index).length} saved (${got} new${failedN ? ', ' + failedN + ' failed' : ''})`;
}

// Cronometer: there's no public API for personal accounts, so this signs in the way the web app
// does (as the open-source gocronometer client does) and downloads the Daily Nutrition export,
// the same file as Settings > Export Data. Needs CRONOMETER_USERNAME and CRONOMETER_PASSWORD
// secrets. The web app's GWT version codes change when Cronometer updates it, so they're read
// fresh from the app's own files each run (CRONOMETER_GWT_PERMUTATION / _HEADER override them).
const CM = 'https://cronometer.com';
const CRONOMETER_SINCE = '2026-11-09'; // the day logging got consistent: nothing earlier counts
const GWT_DEFAULT = { permutation: '7B121DC5483BF272B1BC1916DA9FA963', header: '2D6A926E3729946302DC68073CB0D550' };
async function cronometer() {
  const user = process.env.CRONOMETER_USERNAME, pass = process.env.CRONOMETER_PASSWORD;
  if (!user || !pass) return 'not set up (add CRONOMETER_USERNAME and CRONOMETER_PASSWORD secrets)';
  const jar = new Map();
  const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
  async function go(url, opts = {}) {
    const headers = Object.assign({ 'user-agent': UA, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') }, opts.headers || {});
    const res = await fetch(url, Object.assign({}, opts, { headers, redirect: 'manual' }));
    for (const c of res.headers.getSetCookie ? res.headers.getSetCookie() : []) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i).trim(), kv.slice(i + 1).trim()); }
    return res;
  }
  // 1. the sign-in form's anti-CSRF token, then sign in
  const page = await (await go(`${CM}/login/`)).text();
  const csrf = (page.match(/name="anticsrf"[^>]*value="([^"]+)"/) || page.match(/value="([^"]+)"[^>]*name="anticsrf"/) || [])[1];
  if (!csrf) throw new Error('could not find the sign-in form');
  const login = await go(`${CM}/login`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ anticsrf: csrf, password: pass, username: user }).toString() });
  const lj = await login.json().catch(() => ({}));
  if (lj.error) throw new Error('sign-in refused: ' + lj.error);
  const nonce = jar.get('sesnonce');
  if (!nonce) throw new Error('signed in but got no session');
  // 2. the GWT version codes: try overrides, then whatever the live app is using, then the old defaults
  const tries = []; let appJs = '';
  if (process.env.CRONOMETER_GWT_PERMUTATION && process.env.CRONOMETER_GWT_HEADER) tries.push({ permutation: process.env.CRONOMETER_GWT_PERMUTATION, header: process.env.CRONOMETER_GWT_HEADER });
  try {
    const boot = await (await go(`${CM}/cronometer/cronometer.nocache.js`)).text();
    const perms = [...new Set(boot.match(/\b[0-9A-F]{32}\b/g) || [])].slice(0, 6);
    for (const perm of perms) {
      const r = await go(`${CM}/cronometer/${perm}.cache.js`); if (!r.ok) continue;
      const js = await r.text(); appJs = js;
      const at = js.indexOf('CronometerService'), near = at >= 0 ? js.slice(Math.max(0, at - 4000), at + 4000) : '';
      const hdrs = [...new Set([...(near.match(/\b[0-9A-F]{32}\b/g) || []), ...(js.match(/\b[0-9A-F]{32}\b/g) || [])])].filter((h) => h !== perm).slice(0, 12);
      for (const h of hdrs) tries.push({ permutation: perm, header: h });
      break;
    }
  } catch (e) { /* fall through to the defaults */ }
  tries.push(GWT_DEFAULT);
  const gwt = (v, body) => go(`${CM}/cronometer/app`, { method: 'POST', headers: { 'content-type': 'text/x-gwt-rpc; charset=UTF-8', 'x-gwt-module-base': `${CM}/cronometer/`, 'x-gwt-permutation': v.permutation }, body });
  let v = null, userId = null; const okCodes = [];
  for (const t of tries.slice(0, 24)) {
    const res = await gwt(t, `7|0|5|${CM}/cronometer/|${t.header}|com.cronometer.shared.rpc.CronometerService|authenticate|java.lang.Integer/3438268394|1|2|3|4|1|5|5|-300|`);
    const txt = await res.text(), m = txt.match(/OK\[(\d+),/);
    if (txt.startsWith('//OK') && m) { if (!v) { v = t; userId = m[1]; } okCodes.push(t); }
  }
  console.log('Cronometer diag: codes accepted', okCodes.length, 'of', Math.min(24, tries.length));
  if (!v) throw new Error('the web app has changed (GWT codes not accepted) - see the CRONOMETER_GWT_* secrets');
  // The token call: its AuthScope type signature comes from the live app too (it changes with it).
  // The app is split into fragments (deferredjs/<permutation>/N.cache.js): look through them all.
  try {
    for (let n = 1; n <= 40 && !/AuthScope\//.test(appJs); n++) {
      const fr = await go(`${CM}/cronometer/deferredjs/${v.permutation}/${n}.cache.js`);
      if (!fr.ok) { if (n > 3) break; continue; }
      appJs += '\n' + await fr.text();
    }
  } catch (e) { /* fine */ }
  const scopeSig = (appJs.match(/com\.cronometer\.[\w.$]*AuthScope\/\d+/) || [])[0] || 'com.cronometer.shared.user.AuthScope/2065601159';
  let tokTxt = '', token = null, tokRes = null;
  find: for (const code of okCodes) for (const ord of [2, 0, 1]) {
    tokRes = await gwt(code, `7|0|8|${CM}/cronometer/|${code.header}|com.cronometer.shared.rpc.CronometerService|generateAuthorizationToken|java.lang.String/2004016611|I|${scopeSig}|${jar.get('sesnonce') || nonce}|1|2|3|4|4|5|6|6|7|8|${userId}|3600|7|${ord}|`);
    tokTxt = await tokRes.text();
    if (tokTxt.startsWith('//OK')) { token = (tokTxt.match(/"(.*)"/) || [])[1]; v = code; console.log('Cronometer diag: token from code', code.header.slice(0, 6), 'scope', ord); break find; }
    if (/not included in the set of types/.test(tokTxt)) break; // this code can't do it at all: next code
  }
  const mask = (t) => String(t).replace(token || '\u0000', '<token>').replace(/[A-Za-z0-9_-]{32,}/g, '<long>').slice(0, 300);
  if (!token) console.log('Cronometer diag: no token (' + mask(tokTxt).slice(0, 120) + '), trying the session itself');
  // 3. the last 90 days of daily totals (Cronometer allows 10 exports a day; this runs twice)
  const end = new Date(), start = new Date(end.getTime() - 90 * 864e5), day = (d) => d.toISOString().slice(0, 10);
  const range = { generate: 'dailySummary', start: day(start), end: day(end) }, hdr = { headers: { 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin', referer: `${CM}/` } };
  const ses = jar.get('sesnonce') || nonce, variants = [];
  if (token) variants.push(['token', Object.assign({ nonce: token }, range)]);
  variants.push(['sesnonce', Object.assign({ nonce: ses }, range)], ['cookies', range], ['sesnonce+user', Object.assign({ nonce: ses, user: userId }, range)]);
  let csvRes = null, body = '';
  for (const [name, q] of variants) {
    csvRes = await go(`${CM}/export?` + new URLSearchParams(q), hdr);
    body = await csvRes.text().catch(() => '');
    console.log('Cronometer diag: export via', name, csvRes.status, mask(body.slice(0, 120).replace(/\s+/g, ' ')));
    if (csvRes.ok && /^\s*"?Date/i.test(body)) break;
  }
  if (!csvRes.ok || !/^\s*"?Date/i.test(body)) throw new Error('export failed (' + csvRes.status + ')');
  const days = parseNutrition(body).filter((d) => d.date >= CRONOMETER_SINCE);
  if (!days.length) throw new Error('export came back empty');
  await writeFile(new URL('nutrition.json', DATA), JSON.stringify(days));
  return `${days.length} days (to ${days[days.length - 1].date})`;
}
// The daily summary CSV, slimmed to what the town uses.
function parseNutrition(csv) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (q) { if (ch === '"' && csv[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && csv[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = (rows.shift() || []).map((h) => h.trim().toLowerCase());
  const col = (re) => head.findIndex((h) => re.test(h));
  const c = { date: col(/^date/), kcal: col(/^energy/), protein: col(/^protein/), carbs: col(/^(net )?carbs/), fat: col(/^fat/), fiber: col(/^fiber/), done: col(/^completed/) };
  const num = (r, k) => (c[k] >= 0 && r[c[k]] !== '' ? Math.round(parseFloat(r[c[k]]) * 10) / 10 : null);
  return rows.filter((r) => c.date >= 0 && /^\d{4}-\d{2}-\d{2}/.test(r[c.date] || '')).map((r) => ({ date: r[c.date].slice(0, 10), kcal: num(r, 'kcal'), protein: num(r, 'protein'), carbs: num(r, 'carbs'), fat: num(r, 'fat'), fiber: num(r, 'fiber'), done: c.done >= 0 ? /true|yes|1/i.test(r[c.done]) : null }))
    .filter((d) => d.kcal != null && d.kcal > 0).sort((a, b) => (a.date < b.date ? -1 : 1));
}

// Aurora: NOAA's planetary Kp index (observed, then forecast) in 3-hour blocks, so the town's
// northern lights come out on the nights Whitehorse really has a chance of seeing them.
async function aurora() {
  const j = await fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json').then((r) => r.json());
  // NOAA has served this both as rows under a header row and as a list of objects; read either.
  let rows = j;
  if (Array.isArray(j[0])) { const h = j[0]; rows = j.slice(1).map((r) => Object.fromEntries(h.map((k, i) => [k, r[i]]))); }
  const blocks = rows.map((r) => ({ t: String(r.time_tag || '').replace(' ', 'T').slice(0, 16) + 'Z', kp: +(r.kp ?? r.Kp), obs: String(r.observed || '') }))
    .filter((b) => b.t.length > 10 && isFinite(b.kp)).map((b) => [b.t, Math.round(b.kp * 100) / 100, b.obs === 'observed' ? 1 : 0]);
  if (!blocks.length) throw new Error('no Kp blocks');
  await writeFile(new URL('aurora.js', DATA), 'window.AURORA_KP = ' + JSON.stringify({ at: new Date().toISOString(), blocks }) + ';\n');
  return `${blocks.length} blocks, max Kp ${Math.max(...blocks.map((b) => b[1]))}`;
}

const MIX_URL = process.env.MIXTAPE_URL || 'https://script.google.com/macros/s/AKfycbyQeDOx5ceRrazG746y_A_HOjKcEiNU_hT7XoVrWC0sVB8nHxkKo3oguCQZboW8WLTGDw/exec?mix=241ecf2026b34469b03a78dbc5f2b578';

// Runs recorded on the phone (OpenTracks): the launcher sends each one to the relay in Strava's shape
// (summary and an 18-height elevation profile, no map), and they're read here with the mixtape's link
// plus &runs=1. They're merged into strava.json so the town counts them like Strava activities; a run
// that also reached Strava (a start within 10 minutes) counts once. A saved copy covers a night the
// relay doesn't answer.
async function phoneRuns() {
  const cache = new URL('phone-runs.json', DATA);
  let runs, note = '';
  try {
    const res = await fetch(MIX_URL + '&runs=1', { redirect: 'follow' });
    if (!res.ok) throw new Error('relay ' + res.status);
    let j;
    try { j = JSON.parse(await res.text()); } catch { throw new Error('the relay sent a page, not runs'); }
    if (j.error) throw new Error(j.error);
    if (!Array.isArray(j.runs)) throw new Error('the relay is running old code (Deploy > Manage deployments > edit > New version)');
    runs = j.runs.filter((r) => /^phone-\d+$/.test(String(r.id)) && /^\d{4}-\d{2}-\d{2}T/.test(String(r.start_date_local)));
    await writeFile(cache, JSON.stringify(runs));
  } catch (e) {
    note = ` (relay: ${e.message}; used the saved copy)`;
    try { runs = JSON.parse(await readFile(cache, 'utf8')); } catch { runs = []; }
  }
  let acts = [];
  try { acts = JSON.parse(await readFile(new URL('strava.json', DATA), 'utf8')); } catch {}
  acts = acts.filter((a) => !String(a.id).startsWith('phone-'));
  const at = (s) => Date.parse(String(s).slice(0, 19) + 'Z');
  const starts = acts.map((a) => at(a.start_date_local));
  let added = 0;
  for (const r of runs) {
    const s = at(r.start_date_local);
    if (!s || starts.some((x) => Math.abs(x - s) < 10 * 60e3)) continue;
    acts.push(r); added++;
  }
  acts.sort((a, b) => (a.start_date_local < b.start_date_local ? -1 : 1));
  if (!runs.length && !note) return 'none yet (record one in OpenTracks with the launcher\'s Strava page set up)';
  await writeFile(new URL('strava.json', DATA), JSON.stringify(acts));
  return `${added} of ${runs.length} phone runs added${runs.length - added ? ` (${runs.length - added} already on Strava)` : ''}${note}`;
}

// The mixtape: the phone launcher (growup-blocker) counts every song you play and sends the week's
// top 10, with little covers, to your relay script once a day. MIXTAPE_URL is that script's read-only
// link (run setupMixtape in it). It becomes the record corner in the Slow Pour.
async function mixtape() {
  // (read-only: it gives out the songs and nothing else, so it can live here rather than in a secret)
  const url = MIX_URL;
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error('relay ' + res.status);
  const body = await res.text();
  let j;
  try { j = JSON.parse(body); } catch { throw new Error(/isn.t valid/.test(body) ? 'the relay is running old code (Deploy > Manage deployments > edit > New version)' : 'the relay sent a page, not the mixtape'); }
  if (j.error) throw new Error(j.error);
  const weeks = (j.weeks || []).filter((w) => w && w.from && Array.isArray(w.tracks)).slice(0, 5).map((w, i) => ({
    from: w.from, soFar: !!w.soFar, plays: w.plays || 0,
    tracks: w.tracks.slice(0, 10).map((t) => ({ title: String(t.title || ''), artist: String(t.artist || ''), plays: t.plays || 0, last: t.last || 0,
      ...(i < 2 && typeof t.cover === 'string' && /^[A-Za-z0-9+/=]+$/.test(t.cover) && t.cover.length < 12000 ? { cover: t.cover } : {}) })),
  }));
  if (!weeks.length) return 'nothing yet (open the launcher once the relay link is set)';
  await writeFile(new URL('music.js', DATA), 'window.MUSIC = ' + JSON.stringify({ at: new Date(j.at || Date.now()).toISOString(), source: 'mixtape', weeks }) + ';\n');
  return weeks.map((w) => `${w.from}${w.soFar ? ' (so far)' : ''}: ${w.tracks.length} songs`).join(', ');
}

// Weather: what it's doing in Whitehorse right now, saved for when the page itself can't ask.
async function weather() {
  const j = await fetch('https://api.open-meteo.com/v1/forecast?latitude=60.72&longitude=-135.05&current=weather_code,temperature_2m,wind_speed_10m&timezone=America%2FWhitehorse').then((r) => r.json());
  const c = j.current || {};
  const wx = { at: new Date().toISOString(), code: c.weather_code ?? null, temp: c.temperature_2m ?? null, wind: c.wind_speed_10m ?? null };
  await writeFile(new URL('weather.js', DATA), 'window.WX_SAVED = ' + JSON.stringify(wx) + ';\n');
  return `${wx.temp}°C, code ${wx.code}`;
}

// Commute weather: the temperature in Whitehorse at about 7:30 am and 5 pm every day (when you'd be
// riding in and home), from Open-Meteo's archive plus the last couple of weeks from its forecast API.
async function commuteWeather() {
  const path = new URL('commute_wx.js', DATA);
  let have = {};
  try { const t = await readFile(path, 'utf8'); have = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch {}
  const day = (d) => d.toISOString().slice(0, 10);
  const today = new Date(), from = new Date(today.getTime() - 400 * 864e5);
  const base = 'latitude=60.72&longitude=-135.05&hourly=temperature_2m&timezone=America%2FWhitehorse';
  const fold = (j) => {
    const H = j && j.hourly; if (!H) return 0; let n = 0; const by = {};
    H.time.forEach((t, i) => { const v = H.temperature_2m[i]; if (v == null) return; const d = t.slice(0, 10), h = +t.slice(11, 13); (by[d] = by[d] || {})[h] = v; });
    Object.keys(by).forEach((d) => { const h = by[d]; if (h[7] == null || h[8] == null) return; const am = Math.round((h[7] + h[8]) / 2 * 10) / 10, pm = h[17] != null ? Math.round(h[17] * 10) / 10 : null; have[d] = pm == null ? [am] : [am, pm]; n++; });
    return n;
  };
  // only ask the archive for what we don't have yet (it lags about five days behind)
  const missing = Object.keys(have).length ? new Date(Math.max(from.getTime(), Date.parse(Object.keys(have).sort().slice(-1)[0]) - 10 * 864e5)) : from;
  const end = new Date(today.getTime() - 6 * 864e5);
  let n = 0;
  if (missing < end) n += fold(await fetch(`https://archive-api.open-meteo.com/v1/archive?${base}&start_date=${day(missing)}&end_date=${day(end)}`).then((r) => r.json()));
  n += fold(await fetch(`https://api.open-meteo.com/v1/forecast?${base}&past_days=14&forecast_days=1`).then((r) => r.json()));
  const keep = {}; Object.keys(have).sort().filter((d) => d >= day(from)).forEach((d) => { keep[d] = have[d]; });
  await writeFile(path, 'window.COMMUTE_WX = ' + JSON.stringify(keep) + ';\n');
  return `${Object.keys(keep).length} days (${n} refreshed)`;
}

// Bible ticks: the M'Cheyne plan only has the day each reading was scheduled, so remember when each
// tick box was first seen ticked. A tick first seen on the morning run was most likely done the
// evening before; on the evening run, that day. Ticks from before this began keep the plan's date.
function csvRows(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
async function bibleTicks() {
  // (an unknown tab name quietly returns the first tab instead, so try the spellings in turn)
  let rows = [], head = -1;
  for (const tab of ["M'Cheyne Plan", 'MCheyne Plan', 'M\u2019Cheyne Plan']) {
    const csv = await fetch(`https://docs.google.com/spreadsheets/d/${SHEETS['bible.xlsx']}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}`).then((r) => (r.ok ? r.text() : ''));
    rows = csvRows(csv); head = rows.findIndex((r) => r.some((c) => /^date$/i.test(c.trim())) && r.some((c) => /^family/i.test(c.trim())));
    if (head >= 0) break;
  }
  if (head < 0) throw new Error('no Date column in the plan tab');
  const low = rows[head].map((c) => c.trim().toLowerCase()), di = low.indexOf('date');
  const reads = low.map((c, i) => (/^(family|secret|reading)\b/.test(c) && /^(done|read|✓|✔|tick|check)/.test(low[i + 1] || '') ? i : -1)).filter((i) => i >= 0);
  const iso = (t) => { const m = String(t).match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`; const d = new Date(t); return isNaN(d) ? null : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const path = new URL('bible_ticks.js', DATA);
  let prev = null;
  try { const t = await readFile(path, 'utf8'); prev = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch {}
  const now = new Date(), local = now.toLocaleDateString('en-CA', { timeZone: 'America/Whitehorse' }), hour = +now.toLocaleString('en-CA', { timeZone: 'America/Whitehorse', hour: 'numeric', hour12: false });
  const stamp = hour < 12 ? new Date(Date.parse(local + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10) : local;
  const ticks = {}; let start = null, fresh = 0;
  rows.slice(head + 1).forEach((r) => {
    const d = iso(r[di]); if (!d) return; if (!start || d < start) start = d;
    reads.forEach((ci) => {
      const text = (r[ci] || '').trim(), tick = (r[ci + 1] || '').trim().toLowerCase();
      if (!text || !/^(true|yes|y|x|✓|✔|1|done)$/.test(tick)) return;
      const key = d + '|' + text, old = prev && prev.ticks && prev.ticks[key];
      if (old) ticks[key] = old;
      else { ticks[key] = prev ? { read: stamp, plan: d } : { read: d, plan: d, guessed: true }; if (prev) fresh++; }
    });
  });
  const out = { since: (prev && prev.since) || local, start, perDay: reads.length, ticks };
  await writeFile(path, 'window.BIBLE_TICKS = ' + JSON.stringify(out) + ';\n');
  return `${Object.keys(ticks).length} ticked (${fresh} new, dated ${stamp})`;
}

await step('Google Sheets', sheets);
await step('Strava', strava);
await step('Phone runs', phoneRuns);
await step('Mixtape', mixtape);
await step('Letterboxd', letterboxd);
await step('Book lines', bookLines);
await step('Covers', covers);
await step('Weather', weather);
await step('Commute weather', commuteWeather);
await step('Bible ticks', bibleTicks);
await step('Aurora', aurora);
await step('Cronometer', cronometer);
await writeFile(new URL('status.json', DATA), JSON.stringify(status, null, 2) + '\n');
if (['Google Sheets', 'Strava', 'Letterboxd'].every((k) => String(status[k]).startsWith('FAILED'))) process.exit(1);
