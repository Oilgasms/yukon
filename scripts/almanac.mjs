// Writes data/almanac.json: a small digest of the town's data (lifts, runs, rides, commute, sports,
// weight, Bible, books and films) for the phone launcher's Almanac to draw. No food data.
// Run after update.mjs: node scripts/almanac.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const XLSX = require('xlsx');
const ROOT = new URL('../', import.meta.url), DATA = new URL('data/', ROOT);
globalThis.window = globalThis;
require(new URL('parser.js', ROOT).pathname);
const P = globalThis.FitParser;

const r1 = (x) => Math.round(x * 10) / 10;
const day = (s) => String(s || '').slice(0, 10);
const jsVar = async (file) => {
  try { const t = await readFile(new URL(file, DATA), 'utf8'); return JSON.parse(t.slice(t.indexOf('=') + 1).trim().replace(/;\s*$/, '')); }
  catch { return null; }
};

// The workbook as the page reads it: each cell's shown text, plus its fill colour.
async function sheets(file) {
  const wb = XLSX.read(await readFile(new URL(file, DATA)), { cellStyles: true });
  let theme = ['FFFFFF', '000000', 'FFFFFF', '000000', '4285F4', 'EA4335', 'FBBC04', '34A853', 'FF6D01', '46BDC6'];
  try { const cs = wb.Themes.themeElements.clrScheme; if (cs && cs.length) theme = cs.map((c) => c.rgb || ''); } catch {}
  const fillOf = (st) => !st || st.patternType !== 'solid' || !st.fgColor ? '' : st.fgColor.rgb ? st.fgColor.rgb : st.fgColor.theme != null ? theme[st.fgColor.theme] || '' : '';
  return wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name], rows = [], fills = [];
    if (!ws['!ref']) return { name, rows, fills };
    const R = XLSX.utils.decode_range(ws['!ref']);
    for (let r = 0; r <= R.e.r; r++) {
      const row = [], fill = [];
      for (let c = 0; c <= R.e.c; c++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        row.push(cell ? (cell.w != null ? cell.w : cell.v == null ? '' : String(cell.v)) : '');
        fill.push(fillOf(cell && cell.s));
      }
      rows.push(row); fills.push(fill);
    }
    return { name, rows, fills };
  });
}

// One name per exercise, however it was written down.
function liftName(n) {
  n = String(n || '').toLowerCase();
  if (/romanian deadlift|\brdl\b/.test(n)) return /\bdb\b|dumbbell/.test(n) ? 'db romanian deadlift' : 'romanian deadlift';
  if (/glute bridge|hip thrust/.test(n)) return 'hip thrust / glute bridge';
  n = n.replace(/\b(standing|flat|machine)\b/g, '').replace(/flye/g, 'fly').replace(/\b(wide|neutral|close)( grip)?\b/g, '');
  n = n.replace(/^\s*seated leg curl/, 'leg curl').replace(/\bdumbbell\b/g, 'db');
  return n.replace(/\s+/g, ' ').trim();
}

const out = { updated: new Date().toISOString() };
const work = P.parseWorkbook(await sheets('workouts.xlsx'), new Date());
const ev = work.events || [];

// Lifts: every exercise done in five or more sessions, its heaviest set each time.
const lifts = ev.filter((e) => e.kind === 'lift').sort((a, b) => (a.date < b.date ? -1 : 1));
const reg = new Map();
for (const e of lifts) {
  const seen = new Map();
  for (const s of e.sets || []) {
    const n = liftName(s.n); if (!n || !(s.w > 0)) continue;
    const o = seen.get(n); if (!o || s.w > o.w || (s.w === o.w && s.r > o.r)) seen.set(n, s);
  }
  for (const [n, s] of seen) { if (!reg.has(n)) reg.set(n, []); reg.get(n).push([e.date, s.w, s.r || 0]); }
}
out.lifts = [];
for (const [name, pts] of reg) {
  const ws = pts.map((p) => p[1]).sort((a, b) => a - b), med = ws[ws.length >> 1];
  const keep = pts.filter((p) => p[1] >= med * 0.4);
  if (keep.length >= 5) out.lifts.push({ name, sets: keep });
}
out.lifts.sort((a, b) => b.sets.length - a.sets.length);
out.sessions = lifts.map((e) => [e.date, Math.round(e.tonnage || 0), e.prCount || 0]);
const bests = {};
for (const e of lifts) for (const [k, v] of Object.entries(e.bests || {})) if (v && (!bests[k] || v > bests[k][1])) bests[k] = [e.date, v];
out.bests = bests;

out.commute = [];
const wx = (await jsVar('commute_wx.js')) || {};
for (const e of ev.filter((e) => e.kind === 'commute')) {
  const t = wx[e.date]; out.commute.push([e.date, r1(e.km || 0), t ? t[0] : null, t ? t[1] : null]);
}
out.sports = ev.filter((e) => e.kind === 'sport').map((e) => [e.date, String(e.sport || e.label || 'sport').toLowerCase()]);
out.weight = ev.filter((e) => e.kind === 'weight' && e.value).map((e) => [e.date, e.value]);
out.active = [...new Set(ev.map((e) => e.date).filter(Boolean))].sort();

// Strava: runs and rides that aren't the commute.
let strava = [];
try { strava = JSON.parse(await readFile(new URL('strava.json', DATA), 'utf8')); } catch {}
const act = (a) => [day(a.start_date_local), r1((a.distance || 0) / 1000), a.moving_time || 0, Math.round(a.total_elevation_gain || 0), a.name || ''];
out.runs = strava.filter((a) => /Run/.test(a.sport_type) && a.distance > 500).map(act).sort();
out.rides = strava.filter((a) => /Ride/.test(a.sport_type) && !a.commute && a.distance > 500).map(act).sort();
for (const a of strava) if (/Run|Ride|Walk|Hike/.test(a.sport_type)) out.active.push(day(a.start_date_local));
out.active = [...new Set(out.active)].sort();

// Bible: chapters ticked off, by the day they were read.
const ticks = await jsVar('bible_ticks.js'), bible = {};
if (ticks && ticks.ticks) for (const t of Object.values(ticks.ticks)) if (t.read) bible[t.read] = (bible[t.read] || 0) + 1;
out.bible = Object.entries(bible).sort();

try {
  out.books = P.parseReading(await sheets('books.xlsx')).filter((b) => b.date)
    .map((b) => [b.date, b.title, b.pages || 0, b.stars == null ? null : b.stars]).sort();
} catch { out.books = []; }
const films = (await jsVar('films.js')) || [];
out.films = films.filter((f) => f[2]).map((f) => [f[2], f[0], f[1], f[3] == null ? null : f[3], f[4] ? 1 : 0]).sort();

await writeFile(new URL('almanac.json', DATA), JSON.stringify(out) + '\n');
console.log(`almanac: ${out.lifts.length} lifts, ${out.sessions.length} sessions, ${out.runs.length} runs, ${out.rides.length} rides, ${out.commute.length} commutes, ${out.books.length} books, ${out.films.length} films`);
