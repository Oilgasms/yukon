// Things the mice say about particular books, keyed by lower-case title. Written by hand for the
// first few; scripts/update.mjs asks Claude for lines about any newly finished book.
window.BOOK_LINES = {
  "the power and the glory": [
    "the whisky priest! a saint with a bottle in his pocket. you did say you love a drunken priest",
    "Mr Tench and his teeth… I can’t stop thinking about that dentist",
    "the lieutenant thought he was the righteous one. Greene loved a muddle like that",
    "that ending, with the new priest knocking at the door. hope never quite dies, does it?",
    "reading it while moving house sounds like a pilgrimage of its own, love"
  ],
  "the trial": [
    "Josef K. never did find out what he was charged with. I double-checked my own papers",
    "“Before the Law” — that doorkeeper still haunts me. the door was meant for him all along",
    "“like a dog!” oof. Kafka didn’t do happy endings",
    "you said dreamy isn’t your genre. Kafka’s dreams are more like Tuesday paperwork",
    "Kafka asked Max Brod to burn it. thank goodness he didn’t listen"
  ],
  "on the calculation of volume 1": [
    "Tara Selter and her eighteenth of November. imagine every day being the same day",
    "I’d go spare if Thomas forgot me every single night",
    "circles and cycles and rules and broken rules — you put it beautifully",
    "an antiquarian book dealer stuck in one day. the library mice are very jealous",
    "so Danish! I had to have a cardamom bun after"
  ],
  "on the calculation of volume 2": [
    "chasing the seasons round Europe to stitch a year out of one day. bold, Tara",
    "a travelogue and a cliffhanger! you’ll be wanting volume three",
    "still the eighteenth of November? I’d have run out of socks",
    "I liked her looking for winter. very sensible, coming from the Yukon"
  ],
  "the red tent": [
    "Dinah finally gets to tell her side. Genesis 34 barely gave her a line",
    "Rachel and her stolen household gods — the teraphim! you noticed the old beliefs too",
    "four mothers in one tent: Leah, Rachel, Zilpah and Bilhah. what a household",
    "you said it made you feel like a damn woman. high praise from a raccoon",
    "Dinah the midwife in Egypt — I liked that part best"
  ],
  "angel down": [
    "a whole book in one sentence! I had to stop for breath twice",
    "an angel caught in the barbed wire of no man’s land… I keep picturing it",
    "Bagger is a scoundrel. a scoundrel with a soul, mind",
    "brawny intellectual language and magical realism — you have expensive taste, dear",
    "four and a half stars! the trenches never looked so strange"
  ],
  "chess": [
    "Dr. B played game after game against himself in that hotel room. split his mind in two",
    "Czentovic the champion could barely write a letter. chess is a funny gift",
    "“chess poisoning”! asking for a mouse who plays a lot…",
    "Zweig finished it just before he died in Brazil. it’s heavier, knowing that",
    "a man whose only comfort is the thing driving him mad — you summed it up well",
    "all of it on an ocean liner to Buenos Aires. I’d have stayed in the bar"
  ],
  "of mice and men": [
    "of mice and men! well, I had to read it, dear. the title, you understand",
    "Lennie and his soft things… I'll admit I'd keep well clear of his pockets",
    "“tell about the rabbits, George.” a little place of their own. don't we all want that",
    "poor Candy and his old dog. that one stayed with me for days",
    "Crooks out by the barn, all alone with his books. it broke my heart, love",
    "the best laid schemes o' mice and men gang aft agley. Burns knew. still, we keep scheming",
    "everyone on that ranch wanted something else, didn't they? a place, a friend, a bit of land. the wanting got me",
    "Curley's wife just wanted someone to talk to. nobody ever listened to her, poor thing",
    "George playing solitaire night after night… lonely even with Lennie right there beside him",
    "Slim was the only one with any sense. I'd have him round for tea"
  ],
  "roll your plow over the bones of the dead": [
    "Janina and her horoscopes! I checked mine. Mars was up to something rude",
    "translating Blake with Dizzy over supper… what a lovely friendship that was",
    "she called her dogs her Little Girls. I cried at that, dear",
    "deer tracks round every one of those hunters… the animals had their say, didn't they?",
    "Big Foot choking on a bone in the very first chapter. what a way to open a book",
    "all those hunters, so smug in their towers. I'll not pretend I was sorry, love"
  ],
  "drive your plow over the bones of the dead": [
    "Janina and her horoscopes! I checked mine. Mars was up to something rude",
    "translating Blake with Dizzy over supper… what a lovely friendship that was",
    "she called her dogs her Little Girls. I cried at that, dear",
    "deer tracks round every one of those hunters… the animals had their say, didn't they?",
    "Big Foot choking on a bone in the very first chapter. what a way to open a book",
    "all those hunters, so smug in their towers. I'll not pretend I was sorry, love"
  ],
  "fifteen dogs": [
      "Hermes and Apollo making bets over a pint at the Wheat Sheaf. gods are no better than the pub regulars, love",
      "fifteen dogs given human minds, and only a few of them died happy. that’s a hard sum, dear",
      "Majnoun and Nira, a poodle and a woman learning each other’s words. I cried into my tea",
      "Prince and his poems! a dog writing verse in Toronto. I tried one about cheese. it didn’t scan",
      "Atticus and his pack, wanting to be proper dogs again. I understood him, and I hated that I did",
      "Benjy the beagle, always scheming. we’ve a mouse down at the mill just like him",
      "consciousness is a gift and a curse. you said it better than the gods did, dear",
      "if someone gave me a cat’s mind, would I be happier? I’ll stay a mouse, thank you",
      "only 171 pages, but it’s stayed with me all week",
      "the library mice want to know: would you take the gods’ gift, if they offered?"
  ],
  "the fountainhead": [
      "“Howard Roark laughed.” what a first line. I’ve been laughing on cliff edges ever since",
      "724 pages, love! I read it in instalments between harvests",
      "Ellsworth Toohey… you did say how much she hated social workers. she really did, didn’t she?",
      "poor Peter Keating, building whatever anyone told him to. I know a few mice like that",
      "Roark blew up Cortlandt Homes rather than see it changed. a bit much, if you ask me",
      "that courtroom speech went on for pages. the jury must’ve needed a cup of tea",
      "Gail Wynand and his Banner… a man who could buy anything except what he really wanted",
      "Dominique throwing a statue down an air shaft. dramatic, that one",
      "Henry Cameron died broke but right. Rand did love a stubborn architect",
      "a bit of a slog in the middle, you said. I’ll confess I skipped ahead to the trial",
      "the mice who built the town hall argued about Roark all night. we had to put the lamps out"
  ],
  "fifteen dogs + the fountainhead": [
      "Roark and the fifteen dogs, all of them punished for thinking for themselves. funny you read them back to back",
      "Atticus’s pack and Ellsworth Toohey want the same thing, don’t they? everyone the same, nobody standing out",
      "Prince would’ve got on with Howard Roark. both of them making things nobody asked for",
      "Rand says a mind is everything. Alexis says a mind can break your heart. who’s right, dear?",
      "two books about whether thinking makes you happy. the dogs had a rougher time of it than Roark",
      "nearly 900 pages in a week, love! the library mice are calling you a menace"
  ]
};
