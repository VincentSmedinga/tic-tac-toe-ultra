# World

Read this before changing anything in `shared/world/` or `src/world/`, the countries, their neighbours or levels, the map, how they are built, or anything that plays a world.
The decisions are in [docs/plan.md](../plan.md), World and The rules of a world.

## The maps

- There are three maps to play on, Europe (47 countries), Asia (48) and Eurasia (93, the two together), and a world is played on one of them; `MAP_IDS` of `shared/world/maps.ts` names them (`europe`, `asia`, `eurasia`) and `WORLD_MAPS` gives each as the rules take it.
- Nobody imports a map's drawing: each is fetched when a world on it, or its tile, needs it (`map.test.ts`).
- Per map: its countries' module, its map to draw, its `WorldMap` with the characters, and its level thresholds (`EUROPE_LEVELS`, `ASIA_LEVELS`, `EURASIA_LEVELS` in `country.ts`).

|                         | Europe                                                         | Asia                                                                   | Eurasia                                                                                 |
| ----------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Countries' module       | `countries.ts` (`COUNTRIES`, `CountryCode`)                    | `asia-countries.ts` (`ASIA_COUNTRIES`, `AsiaCountryCode`)              | `eurasia-countries.ts` (`EURASIA_COUNTRIES`, `EurasiaCountryCode`)                      |
| Map to draw             | `map.topo.json`                                                | `asia-map.topo.json`                                                   | `eurasia-map.topo.json`                                                                 |
| Rules' map              | `EUROPE` (`europe.ts`)                                         | `ASIA` (`asia.ts`)                                                     | `EURASIA` (`eurasia.ts`)                                                                |
| Countries, borders      | 47, 129                                                        | 48, 114 (76 over land)                                                 | 93, 256 (171 over land)                                                                 |
| Levels (km²)            | under 55,000, up to 250,000: 16 / 16 / 15                      | under 80,000, up to 400,000: 16 / 16 / 16                              | under 65,000, up to 320,000: 31 / 31 / 31                                               |
| Projection centre       | 10° E 52° N                                                    | 86° E 30° N                                                            | 80° E 45° N                                                                             |
| Frame                   | 6,384 × 7,462 km                                               | 11,236 × 7,360 km                                                      | 15,069 × 10,951 km                                                                      |
| Map size                | 215 kB, 53 kB with brotli                                      | 286 kB, 68 kB with brotli                                              | 475 kB, 112 kB with brotli                                                              |
| Outside the map (`OUT`) | the Middle East, the Caucasus, Greenland, Russia east of 60° E | all of Russia, Africa, the rest of Europe, Papua New Guinea, Australia | Africa south of Egypt and Algeria, Greenland, the Americas, Australia, Papua New Guinea |

- Turkey and Cyprus are on both maps, with the same code and character; their level is the same on both (`asia-countries.test.ts`).
- Eurasia has the 93 countries of the two maps once each (`eurasia-countries.test.ts` against both modules), Russia whole (about 16.95 million km², hard) and its own levels, so eleven countries have another level than on their own map; Turkey and Cyprus keep theirs.
- What Europe's and Asia's builds leave out stays out of Eurasia (the lists under The build); the characters and the shapes are the same tables by code, unchanged.
- Lithuania's primary shape is `thorn`, so that it and Sweden, neighbours over sea on Eurasia, don't share one; `shapes.test.ts` checks the neighbours of all three maps.

## The data

- A map's countries' module holds its countries, by ISO 3166 alpha-3 code (`KOS` for Kosovo, `PSE` for Palestine): per country its land in km², its level and its neighbours over land and over sea.
- It is made by `pnpm world-map` (`scripts/world-map.ts`), never changed by hand; the hand-written type (`Country`, generic in the map's code), the thresholds, `levelOf` and `neighboursOf` are in `shared/world/country.ts`.
- A country's `sea` holds only the countries it borders over sea and not also over land, so `land` and `sea` never share a code.
- The level comes from the land and the map's thresholds (`levelOf(km2, levels)`): under `easyBelow` `easy`, up to `hardAbove` `medium`, above that `hard`.
- The land is measured on the full-detail data in an equal-area projection, so it is a little less than official figures, the same for every country.
- A map to draw is TopoJSON with an object `land` (the map's countries and `OUT`) and an object `sea` (the countries with a coast and `OUT`), each geometry with the country's code as `id` and no properties.
- `OUT` (`OUTSIDE` in `country.ts`) is the land outside the map; it is drawn and claims sea, but it is nobody's neighbour and can't be chosen.
- A map's coordinates are metres in Lambert azimuthal equal-area centred on its centre, with y to the north; `bbox` is the frame, the land plus 150 km on every side, which the sea fills.
- Every map is simplified to 2 km without islands under 5 km².
- Eurasia's file is 475 kB (112 kB with brotli): the three maps are built in about ten seconds in one run, Eurasia taking about half of it and its sea 140,000 points (Europe 58,000, Asia 79,000).
- A map is never imported statically, so it stays out of the app's main script and the Worker: the world screen loads it with a lazy `import()` or with `fetch` of a hashed file (`map.test.ts` fails on a static import of any `*map.topo.json` in `src/`, `shared/` or `server/`).
- The world screen fetches only the map of its world (`loadWorldMap(mapId)`, `loadMap.test.ts`); the service worker keeps both files with the app's other files.
- No static file of a map sits under `/wereld/`, which is a page address.

## The build

- `scripts/world-map.ts` builds every map, each from one `MapConfig`: its countries, what Natural Earth names otherwise (`renamed`), what is merged into a neighbour (`merged`), what is left out as sea (`leftOut`, `islandsLeftOut`), a country split at a meridian (`split`), the Golan (`golan`), `snap`, the clips, the projection's centre, the level thresholds and the output files.
- One run writes every map; it takes about ten seconds, and running it twice gives the same files.
- Europe's and Asia's files must come out byte for byte the same after a change to the script: check `git diff shared/world/countries.ts shared/world/map.topo.json shared/world/asia-countries.ts shared/world/asia-map.topo.json`.
- It downloads Natural Earth 1:10m admin 0 of one release, pinned by its commit, into `node_modules/.cache/world-map/<commit>/`, and checks each file's SHA-256; it is never committed.
- Every map is made from the Dutch point-of-view file; the default (de facto) file is only read for the Golan Heights.
- The Dutch file leaves the Golan in no country: Asia's build takes Israel of the default file, less the Dutch file's Israel, Lebanon, Syria, Palestine and Jordan, drops slivers under 5 km², and gives the rest to Syria.
- Asia's countries snap together on import (0.0001°, about 10 m), or the Golan shares no edges with Israel and Syria and their land border is lost; Europe doesn't snap, because it changes Europe's map.
- Palestine is `PSX` in Natural Earth and renamed to `PSE` in the build.
- Baikonur and the Siachen Glacier are features of their own only in the default file; the Dutch file already has them in Kazakhstan and India.
- Europe: Russia is cut at 60° E and everything west of 25° W (the Azores) is left out, before the data is projected.
- Asia: the Maldives, Chagos, Christmas Island with the Cocos Islands, the Spratly Islands and Scarborough Reef are left out, and so are Japan's islands south-east of 132° E and 30° N (Ogasawara, the Volcano Islands, Minamitorishima).
- Eurasia: Natural Earth cuts Russia at 180°, so a map that crosses it sets `shiftBelow`: a polygon west of 150° W (Chukotka, Wrangel Island, Alaska) is moved 360° east, then all longitudes are turned by the projection's central longitude and projected with it at 0°; mapshaper silently drops what lies east of 180° when it projects, which is why the longitudes are turned and not just moved.
- Eurasia: the Azores, French Guiana, the French Antilles, Réunion, Mayotte, the Caribbean Netherlands and Bouvet Island are left out as islands (`islandsLeftOut`), what Europe's clip cuts off; Asia's five far places and Japan's far islands as there; the merged areas are those of both configs, the Golan is Syria's and the countries snap together as on Asia.
- The sea: a point every 4 km along every coast (simplified to 2 km), each moved up to 25 m by a fixed sequence (exactly straight rows give d3-delaunay slivers), a Voronoi diagram of the points over the frame, and each cell to the owner of its point.
- A country's territory is its land plus its sea.
- The neighbours are computed from the full-detail land, never from the simplified map: simplifying removes small pieces of land and can remove a border.
- mapshaper is pinned to one version, since another version can draw the map differently; after updating it or d3-delaunay, run `pnpm world-map` and check the tests and the diff.
- Dependabot ignores mapshaper and d3-delaunay (`.github/dependabot.yml`), so they are only updated by hand, with the script run again.
- Its tools (mapshaper, d3-delaunay) are dev dependencies; `topojson-client` is a dependency, because the app draws the map with it (`src/world/geometry.ts`).
- mapshaper's `msgpackr-extract` is refused its install script in `pnpm-workspace.yaml`; msgpackr works without it.
- The maps are one line each and in `.prettierignore`.
- The credit "De kaart is gemaakt met Natural Earth." is on Info, under Over; Natural Earth is public domain and asks for none.

## The rules of the graph

- The method is the same for every map: two countries are neighbours when their territories share an edge; touching at a single point doesn't count.
- A border is over land when their land shares an edge, and otherwise over sea.
- Every border is found from both sides, and each map is one connected graph (`countries.test.ts` for Europe, `asia-countries.test.ts` for Asia, `eurasia-countries.test.ts` for Eurasia).
- Every country has at least two neighbours, except Brunei (Malaysia), Mongolia (China) and Timor-Leste (Indonesia) in Asia, which have exactly one, since their other neighbours are outside the map (`asia-countries.test.ts`).
- Eurasia: every country has at least two neighbours, except Brunei (Malaysia) and Timor-Leste (Indonesia), which have exactly one; Mongolia has China and Russia.
- Europe has 47 countries and 129 borders, Asia 48 and 114 (76 over land), Eurasia 93 and 256 (171 over land); a country added or merged in a config changes the counts the tests check.
- The levels are 16 / 16 / 15 in Europe, 16 / 16 / 16 in Asia and 31 / 31 / 31 in Eurasia, each by its own thresholds.
- Every country of a map has a shape in its map to draw, and the map has no country that isn't in its module, apart from `OUT` (`map.test.ts`, per map, Eurasia's too).

## Rules

- The rules of a world are pure functions in `shared/world/rules.ts`, with no browser or Node APIs, for the `World` Durable Object and the app, as the engine is.
- They take the map as an argument (`WorldMap`: per country its code, level, character and its neighbours over land and over sea), so the tests play on small hand-made maps (`rules.test.ts`).
- A country is its ISO 3166 alpha-3 code, `KOS` for Kosovo.
- The character of every country is the family's table in `shared/world/characters.ts`, one table by code for every map; `characters.test.ts` checks that each of the 93 countries of both maps has exactly one.
- The shapes of every country are a table by code too, `COUNTRY_SHAPES` in `shared/world/shapes.ts`: a primary and a secondary shape that differ, the same pair on both maps for Turkey and Cyprus.
- `shapes.test.ts` checks that every country has a pair, that no two neighbours (land or sea) share a primary or a secondary shape, and that each of the 36 shapes is primary one to four times and secondary two to four times.
- A world is stored as its `World`: the field, the players, the owner of every country, the battles played, the battles going on (`fights`), and when it began and ended and who won.
- Players of a shared world don't begin next to each other (#258): `nearbyStart` names the country of another player that a country borders over land or sea, and `createWorld` refuses such a set with `country`, as it refuses two players in one country (`rules.test.ts`).
  It only looks at who begins where, so a world that exists is never looked at again, and a world played alone has no other player.
- A world's field is one the engine plays with more than 36 cells (`isWorldField`), 7 × 7 with five in a row by default; `createWorld` refuses a smaller one with `field`.
- A world has one player alone and, together, two up to `worldPlayersMax(map)`: sixteen on Eurasia, eight on Europe and Asia (and on a world that names no map); each has an id and a shape of their own, and no two begin in the same country (`players`, `country`; `createWorld` takes the map's id as `mapId`).
- Sixteen starts that touch no other start can always be completed on Eurasia, however they were chosen (`rules.test.ts`, random orders); Europe and Asia leave room for fewer, which is why they stay at eight.
- At the start every country is its own bot country, except where the players begin, and every player has three lives (`START_LIVES`).
- An owner is a player or a bot country.
- A player is out without lives or without a country, which a player can lose while defending (`isIn`); their lives stay as they are.
- `checkAttack` answers who defends, or one code: `world-over`, `out`, `own`, `not-neighbour`, `busy`, `locked` or `helper`, checked in that order.
- `not-neighbour`: the country borders none of the attacker's, over land or over sea.
- `busy`: somebody else's battle is going on for the country, or with the player who owns it, or with the attacker as its defender.
- `locked`: the country's owner is a player who isn't there; who is there is passed in (`present`), as only the server knows it.
- A country held by a bot country is defended by that bot country's bot, with its level and character (`defenderOf`), so a country France has taken plays as France.
- `startBattle` keeps one battle going on per attacker: a new attack takes the place of one the attacker never finished, which changes nothing.
- `finishBattle` takes the result (`attacker`, `defender` or `draw`) and the id of the stored game; checking the game itself is for the server.
- The attacker who wins gets the country; the attacker who loses loses a life and no country; a draw changes nothing; a defender never loses a life.
- With the attacker's last life all their countries go to whoever defended, a player or a bot country, and the attacker is out.
- A squire (schildknaap) is a conquered country that its leader named so: `World.squires` holds the codes players named, optional, so a world stored before has none and nothing is migrated.
- Whose squire a country is (`squireOf`): a player's when they named it and hold it, never the country they began in; a bot country's when it holds a country that is not its own, so a bot country has squires only by taking a player's countries, all of them with a player's last life.
- `nameSquire` refuses a country that isn't yours (`not-yours`), the country you began in (`start`), one named already (`already`), a world that is over and a player who is out; naming costs nothing, changes no owner, and has no way back.
- `squiresOf` lists a leader's squires in the order of the world's owners, and `strongestSquire` picks the highest level (hard, medium, easy) and on a tie the lower country code.
- Squires help only against bot countries: any helper in an attack on a player's country is refused with `helper`, and a battle between players is as before.
- `checkAttack` and `startBattle` take the attacker's helper as their last argument, a code of one of their squires or none (`null`); a country that isn't their squire, or the attacked country, is refused with `helper`, after every other reason.
- `helpersOf` says who helps each side: the attacker's helper as chosen, and the defender's, which is the attacked country itself when it is a squire of its holder (its holder plays for the win) and otherwise the strongest squire of the bot country that holds it; nobody against a player.
- `helperBot` says how a squire plays, for the server, the app and the measurement: the level of its own country, and the leader's character when a bot country leads (`leader` is that country) or its own country's when a person does (`leader` is `null`).
- `Fight` and `Battle` keep both helpers (`helpers`: the attacker's and the defender's, each a code or `null`), so a battle means the same if the world changes; a battle without any helper keeps no `helpers`, as one from before.
- `finishBattle` ends a helped battle as any other (a win takes the country, a loss costs the attacker a life, a draw changes nothing, and only the leader ever loses a life), and drops the names of every country that changed hands (`rules.test.ts`).
- What is yours (the bar, "Van jou" in Lijst) is the owners' count, so squires are in it: they are your countries.
- A world is won when one player owns every country of the map, also when they get them with somebody's last life, and over without a winner when every player is out; both end the battles going on.
- A shared world goes on while somebody is in, and a player who is out can still look.
- `Battle.gameId` is null for a battle between players that somebody lost by being away: it keeps no game.
- Who is there, the challenge and the battles between players are the server's: [server.md](server.md), Worlds, Together.
- The `World` Durable Object, its routes and how its battles are kept are in [server.md](server.md), Worlds; each world is played on the map it names (`WORLD_MAPS`), and on Europe when it names none.
- An easier world (#280) has `easier: true`, chosen when it is made and never changed; without it a world plays as before, and a world stored before it has none (`rules.test.ts`).
- In an easier world a country that is `hard` on its map plays as `medium`: `playedLevel(world, country)` says the level played and `playedMap(world, map)` is the map with those levels. The defender, the squire (`helperBot`, `strongestSquire`), the advice and the server's battle and challenge use them, and the app draws the world on `playedMap`, so nothing in an easier world is Moeilijk (no colour, card text, Lijst entry or key); `medium` and `easy` countries and the three lives are unchanged (`rules.test.ts` on all three maps, `advice.test.ts`, `WorldScreen.test.tsx`).
- `worldDays` counts the days on the calendar in the Netherlands from the start to the end (or to now), with `dayNumber` of `shared/stats.ts`: 0 on the same day.

## The start difficulty

- How hard a country is to begin in (`startDifficulty` of `shared/world/start.ts`, #213) is computed from a map's neighbours and levels, never written in a table.
- It is the cheapest way to win your first four countries from it, each bordering the countries you hold by then, over land or sea: a country costs 0 (`easy`), 1 (`medium`) or 3 (`hard`), by its bot's level.
- The score is the exact lowest total (`startScore`), not what taking the weakest neighbour each time gives, which depends on the order of ties.
- 0 is an easy start, 1 or 2 a medium one, 3 or more a hard one, on every map: Europe has 17, 18 and 12, Asia 5, 21 and 22 (`start.test.ts`).
- It ignores squires, other players and the bots' characters, and it doesn't change while a world is played.

## The advice

- `adviseAttack` of `shared/world/advice.ts` (#274) says which country a player had best attack next; it shows nothing itself, the world screen does (The advice on the screen, below).
- It takes what `checkAttack` takes and never names a country `checkAttack` would refuse (`advice.test.ts` checks it from every start on all three maps).
- Only countries a bot country holds can be advised, never one a player holds: nothing measured says how strong a person is.
- A candidate's level is that of the bot that defends it (`defenderOf`, so a country another bot country took plays as that one), raised to the level of its defender's helper when that is higher (`helpersOf`).
- The advice comes from the lowest level among the candidates and says which it is: `easy` is a sure win, `medium` a likely draw with a win possible, `hard` no good choice yet, and then no country is advised.
- Within that level it is the country that opens the most: each neighbour (over land or sea) that the player doesn't hold, can't attack yet and a bot country holds counts 2 if `easy`, 1 if `medium` and 0 if `hard`, by the same effective level.
- "Can't attack yet" means it borders none of the player's countries: a neighbour that is only busy or locked is already attackable and counts for nothing.
- The highest sum wins and a tie goes to the lower country code, so two runs give the same answer.
- It also returns `count`, how many countries that conquest opens (the same neighbours, each once, whatever their level), since `opens` is a weighted sum and the screen says a number of countries (`advice.test.ts` has a case where the two differ).
- It is null when there is nothing to attack (the world is over, the player is out, or every border is a player's, busy or locked).
- It ignores the bots' characters (#269 found none that stands out), the player's shape, their own squire, lives and earlier games.

## The world screen

- `src/world/WorldScreen.tsx` is the whole screen, a full-screen layer for a world (`mode: 'play'`) and for choosing the country you begin in (`mode: 'choose'`); it takes a world of the rules and calls back with `onAttack`, `onChoose` and `onClose`, and asks the server nothing.
- It is a `role="dialog"` with `aria-modal`: the page behind it is `inert` (`inertAround` of `playMode.ts`) and locked (`html[data-world]`), the focus goes into it and back to where it was, and Escape closes Lijst, then the card, then the screen.
- Its parts are `WorldMapView` (the SVG), `WorldCard` (the chosen country), `WorldList` (Lijst, a sheet) and `Hearts`; the look is `WorldScreen.css`.
- The map is `role="img"`, named with what is yours and what you can attack.
- The countries you can attack are drawn once more on top of their colour, striped, as `path.world-target` with `role="button"`, in the order of the tab key: easiest level first, then by name; Enter or Space chooses one and puts the focus on the button of its card.
- A tap anywhere else on the map chooses the country under it (its sea too) or, on the land outside the world or on nothing, puts the card away.
- The sea of a country is its land lightened (`color-mix`), the borders over land are solid and over sea dotted, the land outside the world is hatched, your shape is drawn on the country you began in, and the chosen country has a thick outline.
- A bot country's colour is its level's (`data-level`: lighter for Makkelijk, darker for Moeilijk); a country another bot country has taken has the level of the one that took it, since it plays as that one (`defenderOf`).
- Stripes, hatching, labels and halos are sized in screen pixels, so they are made again from the zoom every time a view is drawn.
- A label is only drawn where the country has room for it at that zoom (`label.room` of `geometry.ts`, the longest stretch of land at the height of its middle).
- Who is whose squire is worked out from the world with the rules' `squireOf` (`squires.ts`); a world with no squires looks and reads as one from before them (`SquireScreens.test.tsx`).
- A squire's land has dots over it in its leader's colour (`SquireMarks.tsx`); the dots are the page's colour on a player's colour and have their own tokens on a bot country's level, at 3:1 or better (`squireDots.test.ts`).
- With a squire or a leader chosen, a dashed line joins each such squire to its leader's own country (the bot country, or the one a player began in, while it is still theirs), arching upwards, and the longest has the pill "schildknaap"; it does not move and a screen reader skips it.
- The card says whose squire a country is ("Polen is schildknaap van Frankrijk.", "België is je schildknaap."), which squires a bot country has, and offers "Maak schildknaap" on your own countries as `nameSquire` allows (`SquireCard.tsx`); Lijst has a key entry, says it in its rows, lists other leaders' squires that have no row under "Schildknapen" (all of a bot's once it has won a world you play alone), and names your own countries (`MineCountry.tsx`, the way there for the keyboard, which can't reach their card), and the map's name ends with how many of yours are squires.
- Naming is `WorldApi.nameSquire`; `useNaming` keeps what each call came to (busy, failed, done) until the next battle, and a refusal loads the world again.
  A shared world shows the other players' squires as they arrive with its `state`.
- Texts: every text is in the dictionaries; the names of the 93 countries of both maps are `world.country.<code>` and the short labels `world.short.<code>` (`src/i18n/countries.ts`, `countryNames.ts`, `countryNames.test.ts`).
- `WorldScreen` takes the map of its world as `mapId` (`europe` when not given); per map it has its countries (`WORLD_MAPS`), its own file, its maximum zoom (`MAX_ZOOMS`), its name and its texts.
- The bar of a world played alone has the map's name as its title (`world.map.name.<id>`: "Europa", "Azië") over "3 van 48 landen"; the bar of a shared world keeps "Wereld met N".
- Choose mode says "Kies je land" over the map's name and its count ("Azië · 48 landen", `world.choose.count`).
- Choose mode never shows a bot's strength or character, since you play your own country yourself: the colours (the three of the levels), the card, Lijst (rows and key) and the countries' accessible names show the start difficulty (`viewStart` of `view.ts`, `WorldScreen.test.tsx`), and so does "Je land" of Nieuwe wereld.
- The card of a bot country shows the two shapes its bot plays with, the primary larger than the secondary, each in its colour and named, and a line saying it plays the secondary when you play the primary (`world.card.shape.*`); a country that was taken shows the holder's two. The shapes are drawn for the eye only (`decorative`): the words name them. The map and Lijst show no shape (`WorldCard.test.tsx`).
- The card says under it how many neighbours the country has and how many of them have the level `easy` ("easy to beat", not just "easy", which would read as the neighbour's colour, its start difficulty).
- The small map of a world's lobby keeps the colours of the bot levels (`viewChoice`), and shows no blocked countries.
- In a shared world's lobby a country that borders another seat's country is blocked (`near` in `CountryState`, `viewChoice`): it is hatched like the land outside the world (`path.world-near`), it is no stop of the tab key, its card replaces the button with "Dit land grenst aan {land}, het land van {naam}. Kies een ander land.", and its row in Lijst has the same words with a button that is `aria-disabled` and named "{land}, niet te kiezen: …" (`WorldLobby.test.tsx`, in three languages).
  The country you hold yourself never blocks you.
- A seat with no country, when every country is somebody's or next to somebody's, reads "Geen land vrij dat je kunt kiezen. Vraag iemand een ander land te nemen." (`room.world.noCountry`); nothing else is done for that case.
- The map's label begins with which map it is (`world.map.which.<id>`: "De kaart van Europa en Noord-Afrika.", "De kaart van Azië.", "De kaart van Europa, Azië en Noord-Afrika." for Eurasia), in play and in choose mode, as the `{map}` of `world.map.label`, `labelNone` and `labelChoose`.
- The map is loaded by `loadWorldMap(mapId)` (`loadMap.ts`) when the screen opens: `fetch` of the map's own hashed file (`map.topo.json?url`, `asia-map.topo.json?url`, `eurasia-map.topo.json?url`), which the service worker keeps with the app's other files, and a lazy `import()` of `geometry.ts`, the only file that imports `topojson-client`.
- A failed load of a map can be tried again, per map.
- `topojson-client` is the one dependency the app got for it; the paths of the map are built from it in `geometry.ts` (about 130 kB as path strings, in km with y down, so the frame is a `viewBox`).

### Pan and zoom

- `useMapView` (`src/world/useMapView.ts`) is our own code with no library: Pointer Events (one pointer drags, two pinch), the wheel, a `wheel` with `ctrlKey` as a trackpad pinch, and the zoom buttons.
- The maths is pure and tested without a browser in `mapView.ts`: a `View` is the middle and the zoom (1 is the whole map, at most the map's own maximum), `zoomAround` keeps a point of the surface where it is, `clampView` keeps the surface on the map, `transformBetween` gives the CSS transform from the drawn view to the live one.
- The maximum zoom is per map (`MAX_ZOOMS` in `mapView.ts`, given to `useMapView`): ×16 for Europe, where Luxembourg is then about 44 px wide, ×32 for Asia, where Singapore and Bahrain are still smaller than a finger on a phone, and ×64 for Eurasia, where its 17,000 km wide frame makes Singapore, Bahrain, Malta and Luxembourg about as wide as on Asia at ×32; their sea counts for a tap and Lijst always has them (`mapView.test.ts`, `WorldScreen.test.tsx`).
- Asia is wider than it is tall (about 1.5 to 1) and Eurasia more so (11 to 8, a band across a phone), so on a phone zoomed all the way out they fill the width with sea above and below; on a wide screen the whole map fits next to the bar, the zoom buttons and the card.
- Beyond a map's frame is sea, in the colour of the sea outside the world (the background of `.world-map`), never the page.
- While a finger moves, only a CSS `transform` of `.world-wrapper` changes. When the gesture ends the view moves into the SVG's `viewBox` and the transform is reset in the same commit, so the map is sharp again (Safari on iOS draws a transformed SVG as a bitmap) and the borders keep their width (`vector-effect: non-scaling-stroke`).
- A tap moves less than 8 px; a drag that moves further takes the pointer (`setPointerCapture`), and the click that follows it is stopped (`onClickCapture`).
- `touch-action: none` is on the map's surface only. `gesturestart` and `gesturechange` are stopped there, so Safari doesn't zoom the page; the page keeps allowing zoom elsewhere.
- The + and − buttons animate the transform for about 200 ms with the Web Animations API, and jump when `useMotion` isn't `full`. There is no inertia.
- The screen opens before anything is drawn on `opening` (your countries and what you can attack, with a margin), so the whole map is never seen first; "Naar jouw landen" goes back to it.
- Tests: `mapView.test.ts`, `useMapView.test.tsx`, `WorldScreen.test.tsx` (Dutch, English and Frisian, on every map) and the stories "Wereld" in the style guide, those on Asia named `Asia…` and on Eurasia `Eurasia…`.

### The advice on the screen

- `WorldScreen` works the advice out from the world it has (`adviseAttack`, in the app, nothing goes through the server), so it moves after a battle, a squire or another player's move without a reload (`WorldPage.test.tsx`, `WorldAdvice.test.tsx`).
- There is none in choose mode, in a world that is over, for somebody who is no player of it, when nothing can be attacked, while the world isn't loaded and while the connection is lost.
- The advised country has a dashed gold outline on a halo and the pin "Advies" with a flag, drawn in screen pixels like the labels and made again from the zoom (`AdvicePin` in `WorldMapView.tsx`); both are `pointer-events: none` and the country's own `path.world-target` stays the button, whose name ends with ", advies".
- The pin points down at the middle of the country, just above its name, so it never covers it.
- Only the card of the advised country has the gold block: level, then "Het opent {count} landen erna." (one country in the singular, nothing for none, never a percentage); the card's button is unchanged.
- When every country that can be attacked is hard there is no mark, and `world.advice.hard` is a line of the `world-strip`.
- When the advised country is off the picture (`isOnScreen` of `adviceMark.ts`, most likely zoomed in on Eurasia) a button on the map's edge, after the zoom buttons, moves the map to it (the zoom stays) and chooses it, as a tap on it does: the keyboard puts the focus on the card's button, and nothing is attacked.
- `edgeSpot` of `adviceMark.ts` puts that button on the line from the middle of the map to the country, clear of the bar, the zoom buttons and the card, with an arrow in that direction (`adviceMark.test.ts`).
- The gold has its own tokens per scheme in `Advice.css`; the three looks share them, and `adviceColours.test.ts` holds the text on them at 4.5:1 and the lines at 3:1.
- No motion; a later pulse may use only opacity or stroke ([motion.md](motion.md)).
- Lijst has no row or tag for it: the country's name for a screen reader already says "advies".

## Playing a world

- The address of a world is `/wereld/<id>` (`parseRoute`, `PAGE_PATHS` and `runWorkerFirst`, checked by `scripts/page-config.test.ts`); an id that is no id of a world is the start screen, and one the server doesn't know says "Deze wereld bestaat niet.".
- `WorldPage` (`src/world/WorldPage.tsx`) asks the server through `WorldApi` (`api.ts`), the HTTP side of `/api/worlds` with the token in the `X-Player-Token` header; every failure is a code (`WorldFailure`: the world's own, or `network`) and the screens have the words.
- It holds what the server answered (`WorldView`, turned into the rules' `World` by `worldOf` of `model.ts`) and a stage: the map (`WorldScreen`), the attack being asked for, a battle, or a refusal said in words with a way back to the map.
- The world's `map` says which map `WorldScreen`, a battle's result and `WorldEnd` play and draw on; a world from before maps is Europe.
- Until the world has come its map isn't known: `WorldScreen` gets `mapId={null}`, loads no map and its bar says "Wereld" (`WorldPage.test.tsx`).
- A battle is not an address: leaving it (✕, back, closing the app) hands nothing in and changes nothing in the world.
- `canGoBack` of `route.ts` is true once the page has been moved around in with `navigate`; ✕ of the map then goes back, and otherwise to Spellen.
- Somebody who is no player of the world (no `you`) sees the map and the cards without "Val … aan", since the rules answer `out` for them; `setLastWorld` is only called for a player.
- The browser remembers the world played last (`getLastWorld` in `identity.ts`) and whether "Tegen een bot" is for one game or a world (`getBotMode`).
- Spellen lists every world of the browser with a small map (`WorldMini.tsx`, painted by `paint.ts` as `WorldMapView` is), see [replay-and-games.md](replay-and-games.md), Worlds in Spellen.

### A battle

- `Battle` (`Battle.tsx`) is the game screen of `/bot` (`LocalPlay`) with the country as the only bot: `LocalPlay` takes `battle` options (a title, your lives next to "Jij", "Stop de aanval", `onEnd` and what stands below a finished game) and never shows a rematch or "Andere keuzes" then.
- The server decides who plays with which shape and who begins (`attack.shapes`, the attacker first; the bot plays its country's primary shape, or its secondary one when the attacker has the primary, see Rules); the bot is called by its country with its level and character ("Frankrijk · Moeilijk · Wildebras"), and thinks in the Web Worker with the pause of `/bot`.
- When the game is over `onEnd` hands the moves in once; the screen says it is saving, and nothing is said to be won or lost before the world has answered (`BattleEnd`).
- A lost connection keeps the moves in the page and says so with "Probeer opnieuw"; any other refusal is said in words with a way back to the map.
- Whenever a hand-in was started and didn't succeed, whether it was refused or the connection was lost, the world may differ from the map, because the first hand-in may have arrived with only its answer lost.
- `Battle` then asks the page to load the world again (`onStale`) on every way out (`Terug naar de kaart`, `onStop`, `onChooseAgain`), and again when a hand-in that was still going when the player left fails afterwards (`Battle.test.tsx`).
- Nothing is loaded again after a hand-in that succeeded, which carries the world, or after a battle that was left before the game ended.
- While the world is loaded again the page keeps showing the map it has, and what the world then says replaces the answer of an earlier hand-in (`WorldPage.test.tsx`).
- Once a game is over `LocalPlay` shows no "Stop de aanval"; after a lost connection "Probeer opnieuw" is the only button.
- What the world answered sets the result: won (the country, how many you have now, which you border now, easiest first), lost (the lives left; no country), a draw ("Nog een keer" asks for a new attack on the same country), or the end of the world.
- A result is a polite status whose heading takes the focus; in play mode it takes the place of the buttons under the field.
- After a won battle, against a bot country or in a duel, the result asks once "Maak {land} je schildknaap?" (`SquireQuestion.tsx`), when `nameSquire` would allow it; "Nu niet" is remembered while the battle is on the screen, a failed call offers "Probeer opnieuw", and the focus goes to "Terug naar de kaart" when it is answered.
- "Kijk terug" is the replay of `/bot`.
  After a battle with squires it gets the two sides too, see [replay-and-games.md](replay-and-games.md), Battles with squires.
- A battle with squires (#198) has up to four bots on two shapes: the defender (the bot country that holds the country), and a helper on each side that has one (`attack.helpers`, each a country with its level and character).
  The helper is a `BotPlayer` with `helper: true` on its side's shape, so a side has at most one bot of each kind (`botAt` of `computer.ts`).
- `LocalPlay` asks the engine whose seat is next (`mover`) and never works it out: the reducer builds a move with the helper flag from it, `useComputerMove` picks the bot of that seat, and your own cells are blocked while a bot's seat is next.
  The attacker's seat always begins, as before; its helper's marks are made by a bot after the usual pause (`botPause`), two bots in a row waiting as bots do.
- The config of the game has `helpers` for the shapes whose side has one, so the moves handed in carry the flags the server expects (`BattleTeam.test.tsx`, against the real `WorldSession`, also the order attacker, defender, attacker's helper, defender's helper).
- With a helper on either side the screen shows the two sides as two groups (`Sides`), each named for a screen reader ("Jij + Duitsland", "Frankrijk + Polen", a side alone by its leader's name), with its leader's colour on the edge, the hearts on "Jij" only and the helper with "schildknaap" and how it plays.
  The side to move has `aria-current`, a tint and a thick line under it, so it isn't told by colour alone.
  A battle with no helper has no groups, as before.
- On a phone the groups stand above the field; on a wide screen (56 rem) they stand left of it, one above the other; in the full screen mode they sit in the bar, small and without their labels.
- The status line names who plays by name, a helper too ("Duitsland denkt na…"), and says where a bot played, for a screen reader.
- The result is as ever (`BattleEnd`).
  A helper that made the line is named under it ("Duitsland maakte de vijf op een rij."), with the field's own row (`rowLabel`), and a lost battle says "Ook Duitsland verliest niets." beside the lost life of the leader, when the attacker had a helper.
  A draw is as before.
- `Battle` takes the finished game (`finished`) to know who made the line; `BattleEnd` is as small as it was and the screens that follow (naming a squire, choosing one, the replay) rely on `Battle`, `BattleEnd`, `Board`'s `squire` input and `Sides`, nothing else.
- `WorldApi.attack` takes the attacker's helper: a country code, or `null` for alone; `WorldPage` always sends it.
- The end of a world (`WorldEnd`) is won (the map's name, all its countries and the days it took: "Azië is van jou! Alle 48 landen, in 23 dagen.", "Eurazië is van jou! Alle 93 landen, …" on Eurasia, with the small map in your colour, which the full screen mode leaves out) or over (the bot country that won the last battle takes all your countries, and the text says they are its squires), with "Nieuwe wereld" (the Wereld choice of "Tegen een bot"), "Naar Spellen", "Kijk terug" after a battle and "Bekijk de kaart".
- A world that has ended opens on `WorldEnd`; its map has no attack to offer.
- To somebody who is no player (no `you`) `WorldEnd` says only that the world has ended, never who won or lost (`WorldPage.test.tsx`).
- Tests: `WorldPage.test.tsx` plays whole battles against the real `WorldSession` (`testApi.ts`: the server's rules with storage in a variable) in Dutch, English and Frisian, `WorldSetup.test.tsx` the choice of a world, and `e2e/world.spec.ts` a world in a browser against the real Durable Object.

### Choosing a squire

- The card of a country you can attack has a row above its button (`SquireRow`): who helps the defender ("Luxemburg helpt Frankrijk.", from `helpersOf`), and who goes with you, with "Wissel".
  The first is left out on the card of a bot country with one squire, which `SquireCard` names already.
  Against a player's country the row is "Schildknapen doen niet mee."; with no squire of yours it says how to get one.
- The strongest of your squires is chosen (`squiresByStrength`, in the order of `strongestSquire`), also for an attack from Lijst and for "Nog een keer" (`defaultHelper`, `squireChoice.ts`).
- `useSquireChoice` keeps another choice for the card that is open only.
- "Wissel" opens `SquireSheet`: a radio group of your squires, the strongest first, and "Niemand" last, and under it your other countries with "Maak schildknaap" (`WorldScreen`'s `onName`).
  The checked radio follows the focus; only Enter, space or a tap chooses it.
  The focus goes into the sheet, to a country just named, and back to "Wissel" when it closes; Escape closes the sheet before the card (`SquireAttack.test.tsx`).
- `WorldScreen`'s `onAttack` gets the squire only when one goes along; `WorldPage` sends `null` otherwise.
- The world refuses a choice that is no squire any more (`helper`): `WorldPage` keeps the map up, the card says so (`refusedHelp`) and the world is loaded again.
- `e2e/world.spec.ts` names a squire, takes it along and plays the battle on a field of three in a row, where who begins wins, so the countries it needs are sure to be won.

### Together

- A world with more than one player is played together (#159): `WorldPage` opens the world's socket (`useWorldSocket`), which joins with the browser's token and comes back by itself like a room's.
- What the socket says is the world from then on; attacking and handing a battle in stay HTTP (`WorldApi`), and `attack` answers an attack or `{ challenge }`.
- The bar says "Wereld met N" and, per player, their shape with how many countries they have (in words for a screen reader); a line under it says who is there and whose countries are locked, and nothing until the world has said so.
- A player is called "Jij", the name they typed, or their shape when they typed none.
- The countries of the others have their shape's colour and their shape on the country they began in while it is theirs; those of a player who is away are greyed out under a hatch (`data-away`, `path.world-locked`).
- A country that can't be attacked says why on its card: `busy` names who plays against which country, with a button that does nothing (`aria-disabled`, described by that sentence), and `locked` says whose it is and that it stays locked until they are back.
- A challenge to you is an `alertdialog` in the card's place with the focus on "Verdedig {country}", which sends `defend`; the level in its text is the country's.
- While your own challenge waits the line says "{name} beslist…" and attacking waits, as it does while the connection is lost ("Even geen verbinding…", the map stays).
- The room the world names (`room`) is played in `Duel`: the room's game (`useRoom`, `OnlineGame` with `battle`) titled "Aanval op {country}", without rematch or leaving, and at its end the result in the reader's own words and "Terug naar de kaart".
- The attack the world names (`attack`: a bot country, or the bot that stands in for a player who didn't answer) is played in `Battle`, as in a world alone.
- What is done here is remembered (`done`), because the world may name a room or an attack a moment longer.
- A battle that ended while you looked at the map, with a bot defending for you, is said on the map in words ("Sanne verovert België.", "Je houdt België!") until your next attack or battle.
- A player who is out (no lives or no country) sees `WorldEnd` for themselves and can look on; the end of the world says who won.
- `WorldTogetherSquire.test.tsx` plays a battle with squires with the socket and the api of the real `WorldSession` (`fakeWorld().socket`), in either order of arrival and after loading again.
- A battle against a bot that stands in for a player that the world no longer has (it lapsed after ten minutes away) is shown as `BattleLapsed`: "Je was te lang weg. Deze aanval telt niet meer.", a status that takes the focus, with the way back to the map; nothing can be played or handed in on it.
- The page counts the battle as gone only from a socket state that is newer than the battle: one that was seen with it (`began.seen`) or one of a connection made after it began (`generation` of `useWorldSocket`), so that a state that was on its way when the attack began never ends it; a hand-in that is going on or went through decides over it, and a world that ended meanwhile shows its end.
- A hand-in that a world played together refuses with `no-battle` says the same sentence instead of "De wereld liet deze aanval niet toe".
- `WorldTogetherLapsed.test.tsx` drops a battle in the real `WorldSession` (`fakeWorld().dropBattles()`) in Dutch, English and Frisian; `Battle.test.tsx` has the refused hand-in.
- Tests: `WorldTogether.test.tsx` drives the page with a fake socket in Dutch, English and Frisian; the stories are "Wereld samen".

### Starting a world

- "Tegen een bot" has a choice at the top between "Eén spel" and "Wereld" (`ComputerGame.tsx`), remembered on the device.
- With Wereld, `WorldSetup` shows "Je wereld" when the world played last is going and is this browser's, on whichever map, with the map's name ("Azië · vanuit Japan", "Eurazië · vanuit Rusland"), and "Nieuwe wereld": the map, your country (chosen on the map of `WorldScreen` in `choose` mode), the field, your shape and "Zo werkt het" with that map's number of countries.
- The map is chosen with the tiles "Kaart" (`MapPicker.tsx`): a button per map with `aria-pressed`, in a `fieldset` whose legend names the group, with a picture that is `aria-hidden` and the name and number of countries as text; there are three, "Europa 47 landen", "Azië 48 landen" and "Eurazië 93 landen", side by side also on a phone, and Europa is chosen first, every time; switching map keeps your country when it is on the new map too, which on Eurasia nearly every country is (`WorldSetup.test.tsx`).
- The pictures of the tiles are the maps themselves (`WorldMini` with nobody playing), so Nieuwe wereld, and a new room or "Een spel beginnen" once Wereld is chosen, load all three files (nothing waits for them: the form is usable at once); until a file is there its tile shows an empty frame.
- Choosing another map keeps your country only when it is on that map too, as Turkey and Cyprus are; otherwise it says "Nog geen land gekozen" again.
- Under the tiles is the checkbox "Makkelijkere wereld" (`EasierChoice.tsx`, #280), unticked at first and, like the map, not remembered; its hint "De Moeilijke landen spelen als Gemiddelde landen." is its accessible description. It is in Nieuwe wereld, in the settings of a new room for a world and in "Een spel beginnen" with Wereld, and nowhere for one game (`WorldSetup.test.tsx`, `StartScreen.test.tsx`, `HousePage.test.tsx`).
- The field picker takes an `allowed` test (`isWorldField`): only fields of more than 36 cells are offered, a field of your own included; 7 × 7 with five in a row is the first.
- "Start de wereld" makes the world on the chosen map (`POST /api/worlds` with `map`), remembers it and goes to its address; without a country it puts the focus on "Kies op de kaart".
- A room and a house start a world on any of the three maps (#182, #267): the settings of a new room and "Een spel beginnen" have the same tiles "Kaart" under "Wereld", Europa first every time, and the room's lobby and the world it makes are on the chosen map; the line of a new room says it ("Wereld · Azië · 3 spelers · 7 × 7, vijf op een rij", `StartScreen.test.tsx`).
- A house starts a world too (#160, [house.md](house.md), Inviting to a world): "Een spel beginnen" has the same choice, and the invited go to a room made as the lobby of the world, where they choose countries and the first seat starts it; the world's ✕ then goes back to the house, because the room was replaced by the world in the history.
- A world from a house has no bots of its own, since the countries are its bots: "Een spel beginnen" hides its part "Bots" with "Wereld", and the house refuses `bots` with `world` ([house.md](house.md), Inviting to a world).
- The house's "Spellen in het huis" lists the worlds started in it, with how each goes and a link to it ([house.md](house.md), Games and guests).
