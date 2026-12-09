# World

Read this before changing anything in `shared/world/` or `src/world/`, the countries, their neighbours or levels, the map, how they are built, or anything that plays a world.
The decisions are in [docs/plan.md](../plan.md), World and The rules of a world.

## The data

- `shared/world/countries.ts` holds the 47 countries, by ISO 3166 alpha-3 code (`KOS` for Kosovo): per country its land in km², its level and its neighbours over land and over sea.
- It is made by `pnpm world-map` (`scripts/world-map.ts`), never changed by hand; the hand-written type, the level thresholds and `neighboursOf` are in `shared/world/country.ts`.
- A country's `sea` holds only the countries it borders over sea and not also over land, so `land` and `sea` never share a code.
- The level comes from the land: under 55,000 km² `easy`, up to 250,000 km² `medium`, above that `hard` (`levelOf`).
- The land is measured on the full-detail data in an equal-area projection, so it is a little less than official figures, the same for every country.
- `shared/world/map.topo.json` is the map to draw: TopoJSON with an object `land` (47 countries and `OUT`) and an object `sea` (the countries with a coast and `OUT`), each geometry with the country's code as `id` and no properties.
- `OUT` (`OUTSIDE` in `country.ts`) is the land outside the world: the Middle East, the Caucasus, Greenland and Russia east of 60° E; it is drawn and claims sea, but it is nobody's neighbour and can't be chosen.
- The map's coordinates are metres in Lambert azimuthal equal-area centred on 10° E 52° N, with y to the north; `bbox` is the frame, the land plus 150 km on every side, which the sea fills.
- The map is simplified to 2 km without islands under 5 km², so it is drawn from about 215 kB (53 kB with brotli).
- The map is never imported statically, so it stays out of the app's main script and the Worker: the world screen loads it with a lazy `import()` or with `fetch` of a hashed file (`map.test.ts` fails on a static import in `src/`, `shared/` or `server/`).
- No static file of the map sits under `/wereld/`, which is a page address.

## The build

- `scripts/world-map.ts` downloads Natural Earth 1:10m admin 0, the Dutch point-of-view file, of one release pinned by its commit and SHA-256, into `node_modules/.cache/world-map/`; it is never committed.
- It takes about five seconds, and running it twice gives the same files.
- The small countries merged into a neighbour are in `MERGED`, and the 47 in `WORLD`; a country added or merged there changes the counts the tests check.
- Russia is cut at 60° E and everything west of 25° W (the Azores) is left out, before the data is projected.
- The sea: a point every 4 km along every coast (simplified to 2 km), each moved up to 25 m by a fixed sequence (exactly straight rows give d3-delaunay slivers), a Voronoi diagram of the points over the frame, and each cell to the owner of its point.
- A country's territory is its land plus its sea.
- The neighbours are computed from the full-detail land, never from the simplified map: simplifying removes small pieces of land and can remove a border.
- mapshaper is pinned to one version, since another version can draw the map differently; after updating it or d3-delaunay, run `pnpm world-map` and check the tests and the diff.
- Dependabot ignores mapshaper and d3-delaunay (`.github/dependabot.yml`), so they are only updated by hand, with the script run again.
- Its tools (mapshaper, d3-delaunay) are dev dependencies; `topojson-client` is a dependency, because the app draws the map with it (`src/world/geometry.ts`).
- mapshaper's `msgpackr-extract` is refused its install script in `pnpm-workspace.yaml`; msgpackr works without it.
- The credit "De kaart is gemaakt met Natural Earth." is on Info, under Over; Natural Earth is public domain and asks for none.

## The rules of the graph

- Two countries are neighbours when their territories share an edge; touching at a single point doesn't count.
- A border is over land when their land shares an edge, and otherwise over sea.
- There are 47 countries and 129 borders, every border is found from both sides, the graph is connected, and every country has at least two neighbours (`countries.test.ts`).
- The levels are 16 `easy`, 16 `medium` and 15 `hard` by the thresholds above (`countries.test.ts`).
- Every country has a shape in the map, and the map has no country that isn't in `countries.ts`, apart from `OUT` (`map.test.ts`).

## Rules

- The rules of a world are pure functions in `shared/world/rules.ts`, with no browser or Node APIs, for the `World` Durable Object and the app, as the engine is.
- They take the map as an argument (`WorldMap`: per country its code, level, character and its neighbours over land and over sea), so the tests play on small hand-made maps (`rules.test.ts`).
- A country is its ISO 3166 alpha-3 code, `KOS` for Kosovo.
- The character of every country is the family's table in `shared/world/characters.ts`; `characters.test.ts` checks that each of the 47 countries has exactly one.
- A world is stored as its `World`: the field, the players, the owner of every country, the battles played, the battles going on (`fights`), and when it began and ended and who won.
- A world's field is one the engine plays with more than 36 cells (`isWorldField`), 7 × 7 with five in a row by default; `createWorld` refuses a smaller one with `field`.
- A world has one to eight players, each with an id and a shape of their own, and no two begin in the same country (`players`, `country`).
- At the start every country is its own bot country, except where the players begin, and every player has three lives (`START_LIVES`).
- An owner is a player or a bot country.
- A player is out without lives or without a country, which a player can lose while defending (`isIn`); their lives stay as they are.
- `checkAttack` answers who defends, or one code: `world-over`, `out`, `own`, `not-neighbour`, `busy` or `locked`, checked in that order.
- `not-neighbour`: the country borders none of the attacker's, over land or over sea.
- `busy`: somebody else's battle is going on for the country, or with the player who owns it, or with the attacker as its defender.
- `locked`: the country's owner is a player who isn't there; who is there is passed in (`present`), as only the server knows it.
- A country held by a bot country is defended by that bot country's bot, with its level and character (`defenderOf`), so a country France has taken plays as France.
- `startBattle` keeps one battle going on per attacker: a new attack takes the place of one the attacker never finished, which changes nothing.
- `finishBattle` takes the result (`attacker`, `defender` or `draw`) and the id of the stored game; checking the game itself is for the server.
- The attacker who wins gets the country; the attacker who loses loses a life and no country; a draw changes nothing; a defender never loses a life.
- With the attacker's last life all their countries go to whoever defended, a player or a bot country, and the attacker is out.
- A world is won when one player owns every country of the map, also when they get them with somebody's last life, and over without a winner when every player is out; both end the battles going on.
- A shared world goes on while somebody is in, and a player who is out can still look.
- `Battle.gameId` is null for a battle between players that somebody lost by being away: it keeps no game.
- Who is there, the challenge and the battles between players are the server's: [server.md](server.md), Worlds, Together.
- The `World` Durable Object, its routes and how its battles are kept are in [server.md](server.md), Worlds; it plays on `EUROPE` (`shared/world/europe.ts`), the 47 countries with their characters.
- `worldDays` counts the days on the calendar in the Netherlands from the start to the end (or to now), with `dayNumber` of `shared/stats.ts`: 0 on the same day.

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
- Texts: every text is in the dictionaries; the names of the 47 countries are `world.country.<code>` and the three short labels `world.short.<code>` (`src/i18n/countries.ts`, `countryNames.ts`).
- The map is loaded by `loadWorldMap` (`loadMap.ts`) when the screen opens: `fetch` of the hashed `map.topo.json?url`, which the service worker keeps with the app's other files, and a lazy `import()` of `geometry.ts`, the only file that imports `topojson-client`. A failed load can be tried again.
- `topojson-client` is the one dependency the app got for it; the paths of the map are built from it in `geometry.ts` (about 130 kB as path strings, in km with y down, so the frame is a `viewBox`).

### Pan and zoom

- `useMapView` (`src/world/useMapView.ts`) is our own code with no library: Pointer Events (one pointer drags, two pinch), the wheel, a `wheel` with `ctrlKey` as a trackpad pinch, and the zoom buttons.
- The maths is pure and tested without a browser in `mapView.ts`: a `View` is the middle and the zoom (1 is the whole map, at most ×16), `zoomAround` keeps a point of the surface where it is, `clampView` keeps the surface on the map, `transformBetween` gives the CSS transform from the drawn view to the live one.
- While a finger moves, only a CSS `transform` of `.world-wrapper` changes. When the gesture ends the view moves into the SVG's `viewBox` and the transform is reset in the same commit, so the map is sharp again (Safari on iOS draws a transformed SVG as a bitmap) and the borders keep their width (`vector-effect: non-scaling-stroke`).
- A tap moves less than 8 px; a drag that moves further takes the pointer (`setPointerCapture`), and the click that follows it is stopped (`onClickCapture`).
- `touch-action: none` is on the map's surface only. `gesturestart` and `gesturechange` are stopped there, so Safari doesn't zoom the page; the page keeps allowing zoom elsewhere.
- The + and − buttons animate the transform for about 200 ms with the Web Animations API, and jump when `useMotion` isn't `full`. There is no inertia.
- The screen opens before anything is drawn on `opening` (your countries and what you can attack, with a margin), so the whole map is never seen first; "Naar jouw landen" goes back to it.
- Tests: `mapView.test.ts`, `useMapView.test.tsx`, `WorldScreen.test.tsx` (Dutch, English and Frisian) and the stories "Wereld" in the style guide.
