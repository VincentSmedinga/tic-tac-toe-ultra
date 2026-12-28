# Plan

## Goal

A game where many players play noughts and crosses together on one big field, each with their own shape: "Boter, Kaas en Eieren Ultra". It is played online and live, each player on their own device, in a room, or together on one screen. Version 1 was plain tic-tac-toe (3×3, two players); the field, the number in a row and the number of players (two to twelve) are chosen by whoever makes the game, and every player chooses one of the thirty-six shapes.

## Decisions

- **Online, live.** Players join a room and see each other's moves immediately.
- **Version 1 is classic 3×3 with two players**, but the engine is already written for N players, any field size and any winning length.
- **Games can be watched again.** A game is its config plus its moves, which the engine keeps; `replayGame` reads a stored game back and `stateAfter` steps through it. Saving the games and the replay screen are milestone 4.
- **Finished games are kept in an archive.** A second Durable Object class, `Archive` (SQLite storage, one object named `games`), holds every finished game of every room, so it outlives the room, which is deleted a day after its last move.
  It was chosen over D1 because it needs no database to create and no extra rights for the deploy token, and a pull request's preview Worker gets an archive of its own, like its rooms; one object holds about 10 GB, and a game is a few hundred bytes, so a family never gets near it.
  A game is saved by the room at the moment the move that wins or draws it is played, whoever is still connected, and once: the room gives it a random id (96 bits, 16 URL-safe characters, `/api/games/:id`) and puts the game in a queue in its own storage (`server/archive-queue.ts`), which survives a failed call, a sleeping room and a rematch: the room's alarm tries again every 30 seconds with the same id (20 times at most, then it is logged and dropped) and the room isn't deleted while a game waits.
  The players are told the id (`gameId` in the `state` message) only once the archive has confirmed the game, so a link never leads to a game that isn't there yet; the time kept is the moment the game ended.
  A stored game also says when it started (`startedAt`, the first move of the round, set by the room; with `finishedAt` it gives the duration; games kept before this have none and are left out of anything about duration, not guessed).
  A game that nobody finishes is **dropped**: it has no result, and the room that held it expires.
  Stored games are never deleted.
- **Who may see a game.** Anyone who has the id, and nobody who doesn't: the id is the link, and it can't be guessed.
  The repository is public but the games aren't.
  A game holds the shapes' moves and the names that were typed, never a token.
  The tokens of the players are kept only as SHA-256 hashes, in a table of their own, to find "your games" again (#17): a list is only for the browser that played, and there is no list of everybody's games.
  The list is `/spellen` (this browser's games, newest first, 20 at a time, the next page after the last game of the one before); a game is `/spel/<id>`, and a link to one that doesn't exist, or can't be read, says so. "Play again" from a game makes a new room for as long as every game is the classic 3×3 with two players; once the field and the shapes can be chosen, it should start a room with the same config.
- **Statistics (#48).** Decided with Vincent on 2026-10-18.
  **Whose:** both.
  The page Statistieken (`/statistieken`) shows the numbers of all finished games together, to anyone who opens it (it holds only counts and shapes: no names, no tokens, no moves of a single game), and the page of played games gets a few lines about the games of this browser, found through the hashed token like the list.
  **How they are kept:** worked out from the archive when asked, never as counters: `GET /api/stats` reads every stored game, `computeStats` (`shared/stats.ts`, pure, tested on a made-up set) counts, and a browser may keep the answer for 30 seconds.
  A family never plays enough games to make that slow, and the numbers are always right, since they can be rebuilt at any moment.
  **What counts:** finished games only; a game that nobody finishes is dropped, as it is now.
  **Your statistics:** `GET /api/stats/mine` (token in the `X-Player-Token` header, `private, no-store`) counts the games of this browser: played, won, lost and drawn, and the shape it played most, shown as a few lines above the list of played games (`OwnStats`, which shows nothing while fetching, on a failure or without games).
  To know whether a browser won, the `players` table keeps which player of the game each owner was (`player_id`, taken from the game's players, which are in the same order as its owners); rows from before have none, count as played, and not as won or lost.
  Days, weeks and hours are counted in Dutch time (`Europe/Amsterdam`).
  Anything about how long a game took leaves out games without `startedAt`; the players X and O of old games are read as the cross and the circle.
  The time of every move is **not** kept (so no thinking time per player, nor a fastest or slowest move); the rooms that were made and the rounds each had **are**: a room has an id of its own (`room-id` in its storage, since the code is used again once a room is gone), notes itself in the archive when it is made (`rooms` table: id, time, seats; a failed note only loses one count, the room still works), and every game it hands over carries that id in a `room_id` column next to the game and never in it, so a room's rounds are its games.
  Rooms and games from before this have no id and are not counted as rooms.
  **Later (2026-12-07, #136):** owners are linked to their player by id, not by position, see "Bots in stored games and statistics" below; what is said about rows from before stays valid.
  **Bots in stored games and statistics (#136).** Decided with Vincent on 2026-12-07, before any room has a bot (#138).
  - **A bot is a stored player with `ai: { level, character }` and no name.**
    Why: the server only sends codes and the app has the words, so the app makes "Bot", or "Bot 1", "Bot 2" … in the order of the players, in the reader's language; level and character are what the statistics and the replay need to tell games apart (#52).
    Alternatives: a stored name "Computer" (one language, and a typed name is never translated); a separate list of bots next to the players.
  - **Owners are linked to players by id, not by position.** A room hands each owner over with the player it was; a bot has no owner, so nothing about it is in the `players` table.
    Why: a bot is a player without an owner, so the lists no longer line up, and an id is right whatever the seats are.
    Alternative: storing an empty owner for a bot (a row in `players` that belongs to nobody).
  - **The statistics count games with bots in the totals, and leave bots out of everything that names a shape** (the shapes, the pairs, the fastest win, the longest run).
    Why: a game with bots is a real game the family played, but a shape's numbers are about the people who play it, and a bot's wins under a shape would be credited to whoever plays that shape another time.
    Alternatives: leaving games with bots out altogether (they are real games); counting bots apart (a new part of the page Statistieken, which nobody designed).
- **TypeScript, React and Vite on Cloudflare.** The same set-up as [Blokhut](https://github.com/VincentSmedinga/blokhut): pnpm, Node 24, Vitest, Playwright, Storybook, Cloudflare, Conventional Commits, pull requests only. Realtime through Durable Objects.
  _Later (2026-12-18, #235):_ Node 26 (see the next entry); the rest stays.
- **Node 26, 26.12 or newer (2026-12-18, #235).** `.node-version` names the major, and `engines` in `package.json` asks for at least 26.12.
  Why: Node 26 is the LTS line, and the `cf` CLI of version 2 of the Cloudflare Vite plugin asks for `^26.12.0` within it.
  Alternative: staying on Node 24, where `cf` asks for 24.22 or newer.
- **One Cloudflare Worker for the site and the rooms.** A Durable Object can't live in a Pages project, so the app is a Worker with static assets (`cloudflare.config.ts`, `@cloudflare/vite-plugin`) and the rooms are Durable Objects in the same Worker; `pnpm dev` runs all of it in one Vite server.
  A pull request's preview is a Worker of its own (`tic-tac-toe-ultra-pr-<number>`, with its own rooms), deleted when the pull request closes, because Workers with Durable Objects get no version-URL previews.
  SQLite-backed Durable Objects run on the Workers Free plan; the WebSocket Hibernation API keeps an idle room free of duration charges.
- **The Durable Object classes are declared in `exports`, not by `migrations`** (#221, 2026-12-18).
  Why: version 2 of `@cloudflare/vite-plugin` reads only `cloudflare.config.ts`, which has `exports` and no `migrations`. The switch goes first and on its own, on the version of the plugin we know, because it can't be undone: Cloudflare refuses a later deploy with `migrations`.
  Alternatives: switching in the same pull request as the plugin (two changes to production at once); staying on version 1 of the plugin with `migrations` (it still gets releases, so this can wait, but not for good).
- **Version 2 of the Cloudflare Vite plugin, with `cloudflare.config.ts` and the `cf` CLI** (#221, 2026-12-18).
  CI builds once more in `Deploy`, because the name of the Worker and the domain are fixed in a build.
  Why: version 1 of the plugin doesn't stay the current one, and version 2 reads only the new file; `wrangler deploy` can't deploy what it builds.
  Alternatives: staying on version 1 for now (it still gets releases, and `cf` was ten days old); changing the name and domain in the built files instead of building again (not documented by Cloudflare).
- **Production is at tttu.nl, on the Worker (#36).** Decided with Vincent on 2026-11-09.
  The domain is registered at mijn.host, which has a shared hosting package (DirectAdmin, Node.js through Passenger, MariaDB) for it, but the game doesn't run there: its rooms are Durable Objects that hold WebSockets, and that package keeps no process running and is not sure to pass WebSockets on, so it would mean a new server, rooms that a restart loses, and no preview per pull request.
  So the registration stays at mijn.host and the DNS of tttu.nl moves to Cloudflare (free plan): a Worker only gets a custom domain in a zone that is active on Cloudflare.
  Only the deploy of `main` claims the domain (the repository variable `PRODUCTION_DOMAIN`); a preview stays on workers.dev, and the workers.dev address of production keeps working.
  `www.tttu.nl` is a redirect rule of Cloudflare to `tttu.nl`, not the Worker's: files that don't wake the Worker would be served on `www` too.
  The cost: an installed app and its data (the list of played games, the seat in a room, the settings) are tied to the address, so who installed the workers.dev address keeps that one until they install tttu.nl.
- **Dependabot's minor and patch updates are merged by the Operator (2026-12-01).** The Coordinator delegates them to the Operator, who squash-merges them one at a time after the checks have passed and follows the deploy of each, as the plugin's Dependabot procedure says; majors go to the owner as an issue.
  Why: the owner doesn't read these updates, and the checks (types, lint, tests, build, the end-to-end game) and the check of the page and `/api/health` after the deploy are what protect the live game.
  Alternatives: the owner merges them (what happened, and left them open for weeks), or auto-merge (turned off on purpose, and it can't follow a deploy).
- **`dependabot.yml` waits, groups and names (2026-12-01).** A cooldown of three days, one group of minor and patch updates for production and one for development, `chore` titles.
  Why: smaller pull requests that are merged one by one, and a broken release is usually pulled before it is proposed.
  Alternative: the single `dependencies` group, so one failing update holds back the rest.
- **`adm-zip` is overridden under the pinned `mapshaper` (2026-12-19, #243).** `pnpm-workspace.yaml` asks for `^0.6.1`.
  Why: the map files come out identical and nothing else changes.
  Alternatives: update `mapshaper` to 0.8 (asks for the fixed `adm-zip` itself, but draws the maps differently and brings an install script), run `mapshaper` on demand outside the dependencies (loses the pinned, locked install), or dismiss the alerts (leaves a known fix unused).
- **An old version in the lock file is refreshed or dropped there, not overridden, when its parent allows it (2026-12-19, #243).** So went the old `minimatch` and the unused docgen plugin of Storybook, which brought the old `glob`.
  Why: nothing is forced past what a parent asks for, and nothing has to be kept up later.
  Alternative: override `glob` to 14.0.6 or newer, a version its parent didn't ask for.
- **Players can type an optional name.** It is kept in the room, not in an account; the shape is what identifies a player.
- **A room has two to twelve seats.** Whoever makes the room says how many (two when nobody says), together with the field (`players` in the body of `POST /api/rooms`, validated with the field).
  The first to join is the one who made it and holds the first seat; the seats are named `X`, `O`, `3`, `4`, … in order.
  The game starts by itself when every seat is taken and every person has chosen a shape, and the one who made the room can also start it earlier, with the people who are there, when there are at least two and all have chosen (`start` message, "Start met 3 spelers").
  From then on nobody new can sit down (`game-started`); the people who play stay for the rematches, with the seats that were left over staying empty.
  The one exception is a room made from a house, whose owner can invite a guest to sit down for the next round (see House).
  The turn order is the order of the seats, and every round the starting player moves one seat on.
  _Later (2026-12-08, #138):_ the one who made the room can put a bot on a free seat before the game, and a person then takes the first seat that is free (see Against the computer, A bot in a room). The game starts by itself when every seat is a bot or a person who has chosen, and starting needs two people besides the bots. The rest stays.
  **A field takes no more players than it has rows of its winning length** (2026-12-07, #135): `maxPlayers` in `shared/room.ts`, see Against the computer.
  **When somebody doesn't come back the game waits for them**, as it does with two; a way to go on without them is for later.
  **The name is "Boter, Kaas en Eieren Ultra"** from here on, with capitals, as one title: "Ultra" is part of the name and not a label next to it, since it is what the game is once it can be played with many people on a bigger field.
  It is the title of the page, of the screen and of the README.
- **The field of a room is chosen by whoever makes it.** The room keeps it (`field` in its state, so a room that sleeps remembers it, and a room from before this is classic 3×3), `POST /api/rooms` takes it (`{ width, height, winLength }`, validated with zod; no body is classic), every `state` message tells it and a rematch keeps it.
  **The sides are odd, the row is free** (decided on 2026-11-28, issue #107): sides 3 to 19, so a field has a middle cell, and one side may differ from the other; the row is any whole number from 3 to 9 that is never longer than the longest side.
  Odd rows only was too narrow: four in a row, for one, was not possible.
  Two in a row stays out, because with two players whoever starts would always win on their second turn.
  The start screen offers three presets, **Klassiek** 3 × 3 with three in a row, **Groter** 7 × 7 with five and **Groot** 15 × 15 with five, and **Eigen veld** with a list of the odd numbers for width and height and a list of every row that fits.
  The picker **suggests the row** that makes a good game (`suggestedRow` in `src/play/field.ts`): five in a row, the classic, as soon as the field is big enough (three on 3 × 3), seven on the biggest fields (17 and 19), following the smaller side; it follows the field while it is the row in use and keeps a row somebody chose.
  The game on one screen and "Speel opnieuw" from a played game choose and keep the field in the same way.
- **A field doesn't have to be a rectangle** (issue #103).
  Decided on 2026-11-28, taking the proposals of the readiness check in the issue.
  - **An outline is a name.** `outline` in the config says which cells of the `width` × `height` box exist; a move stays `{ player, x, y }`.
    A name keeps a stored game small, and its cells never change once games are stored with it: a different form is a new name.
    It is called an outline because "shape" already means a player's mark, and plus and triangle are among those.
  - **A rectangle is stored as before.** It has no `outline`, so old games are not migrated.
  - **Two outlines, each in one size, five in a row.** A **pyramid** of seven rows, 1 to 13 cells wide and centred (49 cells), and a **plus** of 9 × 9 with bars 3 wide (45 cells).
    A centred pyramid is also the mirrored triangle the issue asked for, so there is no separate triangle.
    There is no size to choose yet; the family tries these sizes first.
    Both are wider than the seven columns that fit on a phone, so they scroll there.
  - **Only cells that exist count.** A line wins only when every cell of it exists, and a field is full when every existing cell is taken.
    The early draw works the same way, which matters more here: these fields have fewer long lines.
    A new game needs at least one possible line; with these two outlines every row that fits the box is one (`outline.test.ts`).
  - **Choosing one.** Ready-made choices next to Klassiek, Groter and Groot, on the start screen and in the house.
  - **Not with the growing field** (#44): only a plain field grows.
  - **Lines on the board** run along every side of every cell: between two cells that exist, and round the edge of the form.
    The first idea was lines only between two cells, but in the drawing (28 November 2026) the cells at the edge hardly showed in Rustig; a tint on every cell was the other choice, and the line round the edge was picked.
    A rectangle stays as it is, without a line round it, and the surface behind a field has the form of the field.
  - **An outline a version doesn't know is not read as a rectangle**: the message or the stored game is refused.
    A version from before outlines ignores the name and sees the box, which is why the server learns them one release before the app offers them.
- **The app icon is the game's own drawing.** Four shapes, the cross and the circle on the top row, the fort and the square below, in the colours of the dark scheme (the set that has its contrast on a dark page) on the dark of the page (`#1b1b1f`), in the four cells of a grid of marker lines: one line down and one across and none around, as on the board (the first idea, a # with the shapes in its corner cells, cost too much room: a 2 × 2 keeps the shapes big).
  It is drawn from the paths of the shapes (`PATHS`), not next to them: `scripts/icons.ts` (`pnpm icons`) writes `public/icon.svg` and from it the pictures that browsers and phones ask for (`apple-touch-icon.png` 180 with the background right to the edges, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, the whole picture drawn at 67 % so that it fits the circle of the safe zone, 80 % of the square) with `@resvg/resvg-js`; the SVG itself is square and not rounded, a phone rounds it.
  In a browser tab the lines would be thinner than a pixel, so `favicon.svg` (and `favicon-32.png`) is a version for small sizes: bigger and bolder shapes, no lines, rounded. `scripts/icons.test.ts` keeps the files equal to what the script makes, the maskable icon inside the safe zone and the manifest's icons present at their sizes.
  The same picture is the logo to the left of the title on every screen (`Wordmark`, an `<img>` of `icon.svg`), as high as the two lines of the title, the heart of the old wordmark gone; it is the same dark square in every look and scheme, a look only gives it an edge so that it shows on a dark page. `public/manifest.webmanifest` (name "Boter, Kaas en Eieren Ultra", short name "Tic Tac Toe Ultra" (the name under the icon: "Ultra" alone told nothing next to other apps; iOS may shorten it, which is for the device check on #56), `display: standalone`, `start_url` and `scope` `/`, `lang: nl`, dark theme and background colour) and the tags in `index.html` (icons, manifest, `apple-mobile-web-app-*`, `viewport-fit=cover`) let a person add the game to a home screen, on an iPad or iPhone with "Deel" and "Zet op beginscherm" and on Android and desktop Chrome from the browser; the icons are kept for a day (fixed names), the manifest for an hour (`public/_headers`).
- **Installable, and what that asks of us (#56).** On an iPad and iPhone (Safari) nothing offers to install the game: a person taps "Deel" and "Zet op beginscherm", which works from the manifest, the `apple-touch-icon` and the `apple-mobile-web-app-*` tags.
  Chrome and Edge (Android and desktop) offer it themselves when there is a manifest with icons and a service worker, and we ask for it with a button of our own ("Installeer de app", from `beforeinstallprompt`).
  Both live on the settings page (`src/pwa/InstallHint.tsx`, the section "De app", which is left out where there is nothing to say): the button where the browser can install, and on iOS Safari outside the installed app the line "Tik op Deel en kies Zet op beginscherm." with "Niet meer tonen", which closes it for good (localStorage, with a fallback to memory).
  Other browsers on iOS, a Mac and the installed app show nothing.
- **The service worker is as small as it can be, and the game stays live.** It lives in `service-worker/worker.ts`, which is not served as it is: the build (`service-worker/build.ts`, a Vite plugin) writes `sw.js` next to the files of the app, with the list of the build's files in front of it and the types stripped, and names the cache `ultra-<hash of those files>`, so every build with other files is another worker and another cache (`pnpm dev` has no worker, and `src/main.tsx` registers it only in a build).
  It does three things.
  (1) It never touches `/api/*`, which carries the rooms, the games and the WebSocket: it doesn't answer those requests at all (no `respondWith`), so nothing live can come from a cache, and neither can any request that isn't a GET to our own address.
  (2) A screen (a navigation) is always fetched from the network, so no one opens a page that belongs to an older server; only when that fails the worker answers with `/offline.html`, "Geen verbinding" with a "Probeer opnieuw" that loads the same address again, in the icon's dark and the system's font, since it has to stand alone.
  We chose that over serving a cached shell because every screen but the game on one screen needs the server anyway, and a shell that comes from the cache is how a page of an old build meets a new server.
  (3) The files of the build (scripts, styles, fonts under `/assets/`, which have names that change with their content) are kept at install and answered from the cache, so a launch fetches little more than the page itself.
  A new worker takes over at once (`skipWaiting` and `clients.claim`) and deletes the caches of other builds; `src/pwa/register.ts` asks for a new worker whenever the app comes into sight, and loads the page again when a new worker has taken over and the app is out of sight (never on the game on one screen, which lives only in the page). `/sw.js` and `/offline.html` are served `no-cache` (`public/_headers`).
  Tests: `service-worker/worker.test.ts` runs the worker the build makes against a fake browser (never answers `/api/*` or a WebSocket, falls back to the offline page, a new version deletes the old caches), `src/pwa/*.test.tsx` the registration and the hint, `e2e/offline.spec.ts` the real thing in Chromium (the headers, taking over, rooms that are asked again).
  Playwright's offline mode stops a navigation before the worker sees it, so the offline page itself was seen once by hand: load the build from a server, stop the server, open another address.
  Chromium says the app is installable (`Page.getInstallabilityErrors` is empty); a Lighthouse run on the deployed pull request can say the same.
- **Standalone has no address bar and no back button.** Every screen has the menu (the four places, see Navigation below) or, on a phone while a game is on the screen, a way back to the start; a room's code and link can be copied, and "Terug naar het begin" goes to the start (the seat in the room stays, the start screen leads back to it; leaving for good is "Stoppen" after a game, see Leaving a game), so nothing needs the browser's chrome.
  _Later (2026-12-07, #132):_ every screen has the menu, a game on a phone included, and its Start tab is the way back to the start; the header link is gone. The rest stays.
  Navigation is `history.pushState`, so the swipe back of an iPad or iPhone goes back through the game's own screens.
  A room's connection tries again at once when the page becomes visible or the network returns, and a page that iOS threw out of memory loads again and joins with its token.
  One thing to know: an installed app on iOS has its own storage, apart from Safari's, so it is another browser to the room (another token, name and last room); someone who made a room in Safari and opens the installed app joins it with the code or the link like anyone else.
  The full screen mode (#55, see Full screen below) is there in an installed app too: the app has no browser chrome, but the mode still takes the title and the menu away and gives the board all the room.
- **A link has a face (#56).** A room link or a game link shown in a chat has a picture, `public/og-image.png` (1200 × 630: the icon on the left, the title "Boter, Kaas en Eieren Ultra" in Patrick Hand, the font of the Getekend look, on the dark of the page), made by `scripts/icons.ts` with the icons, and a title and description in `og:` and `twitter:` tags in `index.html`.
  A chat needs the _absolute_ address of the picture, which is different for a preview of a pull request, production and the domain of its own that #36 decides on.
  The build is made once and deployed to all of them, and the address of a deploy is only known after the deploy, so it isn't in the build: the Worker answers the pages of the app and puts the origin of the request in front of the picture (`server/page.ts`; the files of the build, `/assets/*` and the icons, never wake the Worker).
  So the address is right everywhere and after #36 without a change.
  Chosen over a build step per deploy (the build is shared) and over waiting for #36.
  Later (#221, 2026-12-18): `Deploy` does build again, because the name of the Worker and the domain are fixed in a build (see Version 2 of the Cloudflare Vite plugin, under Architecture).
  The origin is still added at request time: one Worker answers on more than one address (workers.dev and tttu.nl).
  The cost: a request for a page now runs the Worker (a few milliseconds; the free plan's 100,000 requests a day is far away for a family game), and a new address of the router has to be added to `PAGE_PATHS` and `runWorkerFirst` too (`scripts/page-config.test.ts` fails otherwise).
  Every address that is not a page is a file, and a page of an address the router doesn't know shows the start screen with a relative picture address, which no chat asks for.
  No `apple-touch-startup-image`: iOS makes its own splash from the icon and the dark background colour, and a picture of its own is only for when that turns out ugly on the iPad.
- **The board is a grid of lines, not a field of boxes.** The # of tic-tac-toe: a line _between_ every two columns and every two rows and none around the field (a 3×3 has two lines across and two down), so the field has no edge to fall off, which also suits the bigger fields and the field that grows (#44).
  The cells have no border, radius or gap and touch each other; the whole cell up to the line is the tap target.
  The lines are one SVG behind the cells (`Board.tsx`, `lines.ts`), in units of one cell, with the pen at a constant width (`vector-effect: non-scaling-stroke`), so nothing moves when a cell gets a shape.
  Every line is in the SVG twice, straight and as a hand draws it (a little crooked, started and stopped a little off, a different weight from line to line, the same every time), and the look shows the one it draws with: **Getekend** by hand in the ink (4 px on a small field, down to 2 px from about 7 columns), **Speels** thick and round in the colour of the edge (6 px, down to 3 px; in the dark scheme the edge is black like the page, so it takes the line token), **Rustig** thin and straight (2 px) in the line token.
  Lines are `--line` or darker, which has 3:1 against the page.
  The shapes are always on `--page` (their contrast is tested against it), so the field is a surface of that colour, half a rem round the grid and without an edge, over whatever is behind it (a wallpaper, a sky).
  A cell is no box any more, so what marks it is drawn on a patch inside it (a rounded square a little smaller than the cell, so it keeps away from the lines; the tap target is still the whole cell): the cell you can play gets a tint under the pointer or a finger (a taken cell never does), the move just played in a replay a tint and a thin ring, the keyboard's cell the focus ring, and every cell of a winning line an orange-yellow background (the win colour at half strength over the page, so the shape on it keeps its contrast; cells of several lines at once are all marked, a corner once, and the cells of a line touch, so a win is one band).
  That a winning cell is told apart by its patch and not by colour alone rests on the band's shape; the replay's thin ring says which move won.
  Dense mode (thin lines and small gaps from five columns) is gone with the gaps.
- **A field that doesn't fit the screen is scrolled inside its frame.** A cell is never smaller than 2.75 rem (44 px, a finger), so a field of seven columns just fits on a phone (the cells touch, there is no gap to lose), and a bigger one is scrolled in its frame, in both directions, starting in the middle; the page itself never scrolls sideways.
  For the keyboard the board is one tab stop, as a grid is: Tab goes in and out, the arrow keys, Home and End move over the cells (a field of 19 × 19 would be 361 stops otherwise).
  Zooming and a view that follows the action are for #44, where the field grows.
- **Players choose their shape.** The shape _is_ the player: the engine's player id, the `player` of a move and a stored game's players are the shape's id (`cross`, `heart`, …; the ids are in `shared/shapes.ts`).
  A room has seats (`X`, `O`, in the order of joining) and a shape per seat; the seat is only how the room knows who is who.
  A player chooses while waiting for the other one, or after joining (`choose` message, validated in the room: the shape must exist and be free); a join may carry the shape this browser had last time (kept in localStorage), which the room takes when it is free, so nothing has to be chosen twice.
  The game starts when every seat has a shape, and **the room waits for as long as it takes**: there is no default, because someone who is there can choose.
  From then on **the shapes are fixed for the evening**: a rematch keeps them, and another shape means another room (a choice between rounds would need a pause after every game; it can come later).
  In a room made from a house nobody chooses: the room takes the shapes the people have in the house, which are unique there (see House).
  In a game on one screen each player chooses too, with the cross and the circle ready, and "Andere vormen" after a game goes back to choosing.
  Games that were stored (or rooms in progress) before this, with the players X and O, are read as the cross and the circle.
- **A game ends in a draw as soon as nobody can win any more** (issue #86), not only on a full field.
  Decided on 2026-11-24, taking the proposals of the issue.
  - **Only the dead position.** The game ends when no player can complete a line of `winLength` whatever the rest of the moves are, because that is exact, cheap and takes no chance from anybody. Announcing a _forced_ draw (best play, on 3×3) would take away the chance that somebody makes a mistake and can't be searched on a big field or with more players, so it is not done; it may come later as a quiet hint.
  - **The check is optimistic.** A window of `winLength` cells in a row is alive for a player when no other player's mark is in it and its empty cells are no more than the turns that player still gets (the turn order is fixed and nobody can pass). It ignores that the others must put their marks somewhere, so it can be late but is never early; a brute-force test checks that over every reachable position of four kinds of small games. It runs on every move and is fast: well under a millisecond on 19 × 19 with 12 players.
  - **The game ends.** It is the same `draw` status, with the same rematch and replay; the board stops accepting moves and the cells that were empty stay empty. The server needs no change: a room's game is read with `replayGame`, so the move that makes the draw certain hands the game to the archive like any other, and a later move is refused with `game-over`.
  - **One text.** "Gelijkspel! Niemand kan meer winnen." (English "A draw! Nobody can win any more.", Frisian and Romanian in the same words). The issue proposed a second, plain text for a draw on a full field, but that draw can't happen any more: when one cell is left, the player to move either wins by filling it or the position was dead already. So there is one text and no second key.
  - **Games stored before this keep reading.** A game that was played on to a full field after its position was already dead has moves after the point where the engine now says draw. `replayGame` reads those moves back as they were (turn order, field and free cells are still checked) and keeps the game drawn, so the replay, the statistics and a game's link are unchanged. The issue thought this couldn't happen; it did, since a dead position was never called. A replay of such a game shows the draw at its end, as before. A room that was in progress at the deploy and is already dead is drawn the next time it is read.
  - The statistics count such a game as any other draw, only shorter: on 3×3 a game can now end after six moves.
- **The moves of a finished game are ranked, and summed up afterwards** (issue #87), the way chess marks them: `!!` brilliant, `!` good, `?!` inaccurate, `?` mistake, `??` blunder.
  Decided on 2026-11-24, taking the proposals of the issue where it had one.
  - **What a rank means.** A move is judged by what it did to the worth of the position, not by whether the game was won. With two players on a position that can be solved completely, the worth is exact (win, draw or loss for the player to move, with best play from both).
    - A move that loses value is a **mistake** (`?`: a win became a draw) or a **blunder** (`??`: a draw or a win became a loss).
    - The only move that keeps the value is **good** (`!`: the only block, the only way to keep the win). It is **brilliant** (`!!`) when it also makes a double threat in a won position: the only winning move, and one that is not obvious because it needs a fork.
    - A move that keeps a won position but is not the fastest way to win is **inaccurate** (`?!`). "Keeps the value but allows an easy mistake" was too vague to test; "wins slower" is exact and is what a chess engine calls it too. It includes not taking a win in one move when the game is won anyway.
    - A move that wins the game, and any move that is not one of the above, has no mark.
  - **What can be shown without solving.** Where nothing is solved (more than two players, a big field, or a position with too many empty cells) only what the position itself shows is judged, and every such move is marked less certain (`certainty: 'tactical'`):
    - a win in one move that was missed is a mistake, and a blunder when the next player then wins at once;
    - a win of the next player that could be blocked and was not is a blunder, and the block is good (with two such wins there is nothing to block and nobody is blamed);
    - a double threat is brilliant when it was the only double threat there was (two players, where it can't be stopped), otherwise good (with more players the others can stop one of the two in between);
    - with two players, a move that hands the opponent a double threat, while another move would not have, is a blunder.
      A move whose rank can't be told has none. With several players (up to twelve) there is no single opponent, so only these tactical ranks exist, and the summary says so; it never pretends to an exact value.
  - **How hard it works.** A position is solved when the field has at most 36 cells and at most 12 cells are empty, within a budget of 250,000 moves tried for a whole game, solving from the last move back so the late, cheap positions are in the table for the early ones; positions are the same when turned or mirrored, in the ways that put the field's cells on its cells. A 3 × 3 takes about 15 ms and a solver kept in the worker makes the next game on the same field instant. When the budget runs out the earlier moves fall back on the tactical ranks. The tactical checks only look near the marks on a big field: 19 × 19 with 12 players and 300 moves takes well under a second (`analysis.test.ts` has a limit of two).
  - **Where it is computed.** In the app, in a Web Worker (`src/replay/analysis.worker.ts`; in a test or an old browser on the page), from the stored `config` and `moves`, by a pure function in `shared/game/analysis.ts`. **Nothing is stored or sent**: no new field in `StoredGame`, no endpoint, so a better analysis later improves old games too and the archive stays as it is (`GamePage.test.tsx`). While it works the replay says "Zetten beoordelen…" and carries on; if it fails the replay says so and has no ranks.
  - **When people see it.** Only after a game, never while one is played: in the replay (the rank of the move just made under the slider, a list of the judged moves to tap, and a dashed ring on the cell that was better for a mistake or a blunder), on the page of a played game, and from the end of a game with a quiet button "Bekijk samenvatting" next to "Kijk terug", which opens the replay on its summary.
  - **Whose moves.** The players are the shapes, called as the replay calls them (the name somebody typed, with the shape, or just the shape); nothing personal is added to what a game link already shows. The old players `X` and `O` are the cross and the circle.
  - **The summary** has per player the moves of each rank, an accuracy figure (the share of the moves that kept the value, from the moves that were solved exactly, with how many that is: none for a game that was not solved), the best move (the first brilliant one, else the first good one) and the biggest mistake (the first blunder, else the first mistake), which jump the replay there, and one friendly sentence.
  - **Not in this issue:** totals over all games (on the page Statistieken: how often each shape is "best", where blunders are made on 3 × 3). It is a follow-up once the ranks are trusted; aggregates would hold only counts per shape, never the moves of one game.
  - **The texts** (the rank names, the summary lines, the less certain notes) are in Dutch, English, Frisian and Romanian. The Frisian and Romanian ones are written by Claude and are **unreviewed**: the Frisian ones need a read by Vincent, the Romanian ones wait with the rest of `ro.ts`.

## Architecture

- `shared/game/`: the game engine, pure TypeScript with no browser or Node APIs. `GameConfig { width, height, winLength, players[], outline? }`, `applyMove(state, move)` with turn order for N players, and a win and draw check that only looks at the last move in four directions, so it also works on a big field. Version 1 uses `{3, 3, 3, [shape, shape]}`, the shapes the two players have chosen.
- `shared/protocol.ts`: the messages between client and server (zod), so both sides share the same types.
  A message from a player is `join` (with a token that is kept in the browser, and an optional name), `move` or `rematch`; the server answers every change with the whole room as a `state` (config plus moves; the receiver rebuilds the game with the engine) and tells only the sender about an `error`. `shared/room.ts` has the players of a room, the game of each round and the room codes: four consonants, so they never spell a word.
- `src/`: the React app: board, shapes, lobby. Shapes are a registry of SVG components; a player is assigned one, and the engine only knows a player id.
- `server/`: the room as a Cloudflare Durable Object with WebSocket, and the archive of finished games (`archive.ts` for the object, `archive-store.ts` for its SQL, which is tested on Node's own SQLite). The server is authoritative: it validates every move with the same engine from `shared/` and sends the new state to all players. Clients only send `{ move: {x, y} }`.

## Shapes and colours

The shapes are drawn by hand: [docs/reference/shapes.png](reference/shapes.png) has the first seven and [docs/reference/shapes-2.png](reference/shapes-2.png) repeats them and adds five more. Twelve shapes, each with its own marker colour (name and number are on the photos):

| Shape                         | Colour           |
| ----------------------------- | ---------------- |
| Cross (X)                     | vivid red 4      |
| Circle (O)                    | royal blue 70    |
| Square                        | grass green 47   |
| Diamond                       | ultramarine 73   |
| Star                          | WG8 (grey)       |
| Plus                          | vivid pink 6     |
| Asterisk, a cross with a line | ice blue 65      |
| Oval (ovaal)                  | viridian 54      |
| Heart (hart)                  | wine red 1       |
| Fort                          | prussian blue 69 |
| Waves (golven)                | orange 23        |
| Gold bar (goudstaaf)          | lemon yellow 35  |

The SVGs follow the hand-drawn lines, so they keep a slightly wobbly, hand-made look, with a line a little thicker than the marker's so that they hold up at small sizes.

**Twenty-four more shapes.** After the drawn twelve there are twenty-four more, drawn on the same 64 × 64 field in the same thick, slightly wobbly line, with 1 to 5 strokes each (a stroke is at least 6 units long and the strokes of one shape are far enough apart not to run together under the thick line). They are taken from the world's writing systems where a letter makes a good, simple shape, and from a few plain symbols: Greek omega, psi, sigma and pi; the Japanese hiragana の (as a spiral, "krul"); the Chinese 人 and 中; the Korean ㅎ; the Arabic noon (a bowl with its dot); the Cyrillic Я; the runes dagaz (a bow tie) and thurisaz (a thorn); the Devanagari प; the Hebrew aleph; Braille dots; Ogham; the Egyptian ankh; and the infinity sign, a triangle, a crescent moon, a lightning bolt, a drop, an anchor and an eye. They are meant to differ from the first twelve and from each other at a glance: bent, looped, dotted, closed or crossing in a different way (a bow tie, a spiral, a bowl and its dot, five dots), and none is a turned or mirrored copy of another.
The list is `SHAPE_IDS` (`shared/shapes.ts`) and `SHAPES` (`src/shapes/shapes.ts`, which says for each what it comes from); the first twelve keep their places, so a stored game and the default choice (the first shapes, for the first players) don't change.
A game still has up to twelve players: the limit is the room's (`PLAYER_LIMITS`), not the number of shapes, which is now three times as big as it needs to be. Going higher is a decision for milestone 3 (the big field).
Every shape is written when it arrives like the rest: stroke by stroke in the time of a shape, 0.8 to 1 second (see Animations). A stroke that is only a dot (the dot of the noon, the pupil of the eye, the dots of Braille) is a short line of about 6 units, so that it has a direction like any stroke.

**Colours.** The colour belongs to the shape and is a design token (`src/styles/tokens.css`), with a lighter set for the dark theme.
Telling shapes apart at a glance, and being colourful, come before matching the markers exactly; but each colour stays in the _hue family_ of its marker (a window of degrees, in `src/styles/palette.test.ts`: red about 25°, royal blue 245°, grass green 145°, ultramarine 305°, pink 355°, ice blue 215°, viridian 165°, wine red 10°, prussian blue 275°, orange 55°, lemon yellow 95°, read from the photos).
Within its window each colour was moved to be as far from all the others as possible, by a search (OKLab distance, also as seen with red-green colour blindness) under these rules: at least 3:1 against the page, at least 80% of the colour a screen can show at that lightness and hue (so no dull colours; the star is grey like its marker), and not neon.
Where drawn colours are close (the three reds, the two greens, the three blues, orange and yellow) they are pulled apart by lightness and hue: the wine-red heart and the prussian-blue fort are the dark ones, the cross is a true red, the plus a magenta, the circle a bright blue, the asterisk a cyan.
Yellow can't be bright and still have 3:1 on white, so the light theme's gold is as golden as the contrast allows.
The test measures all of this, so a later change can't make two shapes look more alike: the smallest distance between two colours went from 6.5 to 10.4 in the light theme and from 4.7 to 8.5 in the dark theme, and under colour blindness from 1.4 to 5.6 and from 1.0 to 5.7.

**Thirty-six colours.** The twenty-four new shapes have no marker, so their colours were found by a search inside the same limits as the old ones, fitted in between the twelve that were already there (which did not change):

- _What may vary._ Hue, as much as it likes; lightness and intensity inside a band, so that no shape looks much heavier or fainter than another on the board. Lightness (OKLab L) is 0.38 to 0.66 in the light theme and 0.59 to 0.90 in the dark one (the band that has 3:1 against the page); chroma is 59% to 90% of what a screen can show at that lightness and hue, so some are a little muted and the most vivid are nearly as vivid as the first twelve (the first twelve stay at 80% or more, the test says so).
- _One colour, two themes._ A new colour's dark version is the same colour, lighter: its hue is within about 16° of the light one, it is 0.14 to 0.26 lighter (OKLab L) and about as vivid. A shape does not change character when the scheme changes.
- _How far apart._ Every pair of the thirty-six is at least 6.9 (light) and 7.0 (dark) apart in OKLab × 100, and at least 2.9 under red-green colour blindness, found by greedy choice and then improving each colour in turn against all the others. Thirty-six colours cannot all be as far apart as twelve (10.4 and 8.5, and 5.6 under colour blindness): the pairs of the first twelve keep their old minimum and every pair with a new colour has the lower one, in `palette.test.ts`. Under colour blindness many colours can only differ in lightness, and the shape itself, not the colour, tells them apart.
- _Hue windows._ A new colour is held to the hue it was found at, in both themes, 8° to either side (a window in `palette.test.ts`), so a later change can't turn a green into a pink.
- _Which colour goes to which shape_ is by feel where the shape suggests one (the drop is blue, the eye sea green, the bolt gold, the anchor slate, the ankh sand, the Chinese 中 red), otherwise by an order that keeps neighbours in the picker apart.
- _Options._ If a different set is wanted (a calmer, tighter band; more muted; fewer colour steps), the search is a small script over the same rules and can be run again: the bands and the distances above are the knobs.

The second drawing adds the oval, heart, fort, waves and gold bar; the person who drew them chose the Dutch names. Photos from a phone hold the place where they were taken, so only a copy without metadata goes in the repository (`.gitignore` keeps the original HEIC files out).

## Look and feel

Everybody chooses how the game looks, for themselves and per device (localStorage; the choices are on the settings page, see Navigation below; before that they were in a footer after every screen, because a button in a corner that floats over the screen covered what people needed).
The gallery of all the shapes ("Alle vormen") is no longer part of the game: it is in the style guide (see Style guide below).
Two choices, both applied before the first paint by `public/appearance.js` (so nothing flashes) and kept up to date by `src/appearance/`:

- **The theme, one of three looks** (`data-look` on `<html>`, `src/styles/look-*.css`).
  All three dress the same screens and share one layer (`look-shared.css`): everything centred, a fluid type scale, a board as big as the room that is left (width and height), screens that slide (a view transition, off for people who want less motion), and the shapes always on `--page` so their tested contrast holds.
  **Getekend** (the first) is warm: paper, marker lines that are a little crooked, a highlighter under the headings (Patrick Hand).
  **Speels** is bright: a colourful sky, big cards with a thick edge and a hard shadow, buttons that go down when pressed (Fredoka).
  **Rustig** is calm: big type, no frames, one big button, almost no wallpaper (the system's rounded font).
  The decision was to keep all three and let people choose, rather than to pick one; the fonts are under the SIL Open Font License, come from the site itself and are fetched only by the look that uses them.
- **Light or dark** (`data-scheme`): it follows the system until a person picks one, and has two buttons, Licht and Donker, never a "Systeem" (the model of [Blokhut](https://github.com/VincentSmedinga/blokhut) and of Lea Verou's [two states are enough](https://lea.verou.me/blog/2026/dark-mode-toggles-two-states-are-enough/)): a pick that is what the system gives anyway is forgotten, so the system is never out of reach.
  The browser's bar takes the colour of the page (`--chrome`, which a look may set itself).
  **The top and the bottom of the screen on an iPhone** (issue #77): iOS 26 and later draw a bar of their own behind the status bar and Safari's toolbar, as a solid extension of the page with a soft fade at its edge, next to a fixed or sticky element near the edge (WebKit's explanation, [bug 301756](https://bugs.webkit.org/show_bug.cgi?id=301756); others see the same, e.g. [fanta-f1#59](https://github.com/Lorenzogallone/fanta-f1/pull/59)), and nothing in CSS or a meta tag turns it off.
  The wallpaper was a fixed layer over the whole screen, so the game got that bar: a plain band over the wallpaper at the top and bottom, and a fade over the logo and the title.
  (A first try covered the status bar with a fixed strip of its own: it was the same kind of element, showed as a band, and did nothing in Safari, where the bar is the system's.) So **nothing of the page is fixed to the screen's edges**: the wallpaper is absolute in the `body`, as high as the page, and scrolls with it, so it runs under the bars like the rest of the content; the layer of the play mode is fixed by design, with a wallpaper of its own. `.app` starts its content a margin _below_ the inset (`calc(1rem + inset)`, not `max`) and has `calc(2.5rem + inset)` under the footer, so the footer isn't pressed against the edge of the device.
  This was found with a screen recording from an iPhone (no simulator was available), and the first check on a phone, in Safari and in the installed app, is that the wallpaper runs under both bars and the logo and the title are whole.
  _Later (2026-12-07, #132):_ the menu is the one exception, `position: sticky; bottom: 0` (see Navigation, The menu at the bottom of the window), and the band iOS draws behind the bottom toolbar or home bar is accepted in the bar's colour. The rest stays: the wallpaper lies in the page, nothing else sticks to an edge, and the top starts a margin below the inset. `.app` has no room under the page any more: the menu runs to the bottom of the device and keeps the home bar clear itself.

The wallpaper (all the shapes scattered over the page, drawn from the same paths) is a component whose loudness is a token of the look.

## Navigation

Issue #81: with the games played, the statistics, three languages, the full screen mode and the install hint, the game was hard to find your way around: most of it was in a footer about 470 px tall on a phone, and the start screen was five cards. Decided on 2026-10-19, after Vincent compared three patterns in drawings (a bottom bar, a menu at the top, a hamburger).

- **Four places: Start, Spellen, Statistieken, Instellingen** (English Home, Games, Stats, Settings; Frisian Begjin, Spultsjes, Statistiken, Ynstellingen). The labels are short so that they fit a quarter of a phone (the longest, "Statistieken" and "Ynstellingen", are 12 letters); the full title stays on the page ("Gespeelde spellen"). A visible label is the accessible name.
- **On a phone a bar of tabs, from 48 rem a row under the title.** Four equal places you move between all day are what a tab bar is for, it is where a thumb is, and it is the way home in an installed app, which has no back button. A hamburger hides the places (two taps, the top corner is the hardest to reach, and a drawer is the most to build and test); a menu at the top is out of reach one-handed and its labels wrap.
  _Later (2026-12-07, #132):_ the same bar at the bottom at every width; the row under the title is gone. The reasons for a bar of tabs stay.
- **The bar is part of the page, at the end of it, and not fixed to the bottom of the screen.** iOS 26 draws a bar of its own behind an element that is fixed or sticky near the edge (see Look and feel, issue #77), and the rule since is that nothing of the page is fixed. On a short screen (the start, with its few cards) the bar is at the bottom of the window; on a long one (the settings, a long list of games) it is at the end of the page and you scroll to it. Making it stick is one CSS line (`position: sticky; bottom: 0` on `.main-nav`) and `MainNav.test.tsx` and `top-edge.test.ts` would change with it; it needs trying on an iPhone, in Safari and in the installed app, first.
  _Later (2026-12-07, #132):_ replaced: the bar sticks to the bottom of the window, see The menu at the bottom of the window.
- **A game on a phone has no bar.** The board keeps all its room, and the header gives way to a "‹ Terug naar het begin" link (the title stays for screen readers). A room is not lost by leaving it: the start screen offers the way back. From 48 rem the row stays in a game, there is room.
  _Later (2026-12-07, #132):_ replaced: a game has the bar too, and the link is gone. What stays: the title is there for screen readers, and the start screen offers the room you are in.
- **The settings page (`/instellingen`) holds what was in the footer:** Uiterlijk (Thema, Licht of donker, Animaties), Taal, the name ("Wie ben je?"), "De app" (the install hint, only where it applies) and "Over" (what the game is, the version, the fonts, a link to the code). Each is kept per device and applied at once.
  Later (2026-12-07, #133): "Over" moved to the page Info, below; the rest of the list stays.
- **There is no footer.** What it held is the menu or the settings page.
- **The start screen is about one thing.** A big "Nieuwe kamer" makes a room with what the last one was made with (two players, 3 × 3 the first time); the line under it, "2 spelers · 3 × 3, drie op een rij · Aanpassen", opens the number of players and the field picker where they stand. Joining with a code is one row, "Samen op één scherm" and "Tegen de computer" are the next buttons, and the name lives on the settings page, with a line at the end of the start screen ("Je speelt als …", or "Voeg je naam toe") that links there. The room you are still in comes first, as before.
- **Info is a page at `/info`, reached from the start screen and the settings page, not a fifth place in the menu** (2026-12-07, #133).
  It belongs to the Settings place: on `/info` the menu marks Instellingen, the way a replay belongs to the games.
  Why: four tabs already fill a quarter of a phone each, and the longest labels ("Statistieken", "Ynstellingen") don't fit a fifth of a 375 px phone; the house was decided the same way.
  Alternative: a fifth tab, with shorter labels or smaller text, which would change the decisions of #81 and House.
- **Info covers the whole game in short sections, and takes over "Over" from the settings page** (2026-12-07, #133).
  A section per subject, each with a link to where it is done: what the game is, how to play, bigger fields and more players, playing together, against the computer, the games played and the statistics, full screen, looks and language, and Over (the family, the version, the fonts, the code).
  The start screen ends with a line "Hoe werkt het spel?" under "Je speelt als …", and the settings page has the same link where Over was.
  Why: one place that explains everything is easier to find than explanations spread over the screens, and Over is about the game rather than a setting.
  Alternative: only the rules and how to join a room.
- **Later:** "Dit apparaat vergeten" on the settings page (it would also lose the list of played games, so it needs a warning).

### The menu at the bottom of the window

Issue #132, decided on 2026-12-07. It replaces three decisions of #81 above, which are marked.

- **The menu is always visible at the bottom, on every device and every screen, games and rooms included; only full-screen mode covers it.**
  Why: the four places are always one tap away, also in an installed app, which has no back button, and one pattern on every device is simpler to learn and to keep up.
  It costs height: about 64 px of roughly 630 px on a laptop, and on a small phone in landscape (an iPhone SE, about 330 px visible in Safari) about a sixth when compact; 3 × 3 fits, 5 × 5 just fits, a bigger field scrolls, and full-screen mode gives the board all the room.
  Alternatives: keep #81 (the bar at the end of the page, none in a game on a phone); a row at the top that sticks on wide screens (more usual on a laptop, but two patterns).
- **The bar is `position: sticky; bottom: 0`, not `fixed`, and it is the one exception to "nothing of the page is fixed to the screen's edges" (Look and feel, #77).**
  Why: sticky keeps it part of the page, so it never covers the end of a screen and needs no padding to make room. The band iOS 26 draws behind it is accepted, because at the bottom it carries the bar's colour, as it does for the full-screen layer.
  While the on-screen keyboard is open on a text field (a touch screen and a focused text field) the bar stops sticking and is at the end of the page, so it neither covers the field nor floats over the page.
  Alternatives: `fixed` (covers the end of a page unless padded); an app shell with `main` as its own scrolling box (nothing fixed, but Safari's toolbar no longer shrinks, a tap on the status bar no longer scrolls up, and the scroll handling of #76 would have to be redone).
- **In a game on a phone the header with "‹ Terug naar het begin" goes; the Start tab is the way back.**
  The header shows nothing and keeps the title for screen readers; that holds for a phone that is turned (a window less than 30 rem high) too.
  Why: the bar now shows in a game, a second way to the start would only cost the board height, and leaving the header out gives back part of what the bar takes.
  Alternative: keep the slim header link.
- **In a window less than 30 rem high the bar is compact, with the icon beside the name** (about 48 px high, every tab at least 44 by 44 px).
  Why: a phone in landscape needs every pixel of height for the board.
  Alternative: one size everywhere.
- **At the bottom edge the bar is a strip as wide as the window, not a floating card**: the page colour, and only a top edge in the style of the look (Getekend a crooked ink line, Speels its thick edge, Rustig a thin line).
  Why: iOS draws the bar's colour under it to the edge of the screen, and a card with a border and a shadow would float over a band of its own colour.
  Alternative: keep the card, and accept that band.

## Leaving a game

Issue #88. Before it, a room could not be left: closing the page or going to the start only dropped the connection, so the others saw "even weg… wacht op terugkomst" for ever and the leaver's start screen kept offering the room. Decided with Vincent on 2026-10-19; the proposals of the issue were accepted.

- **A real `leave` message, for good, once the round is over.** During a round, before the game or while choosing it is refused (`game-not-over`): a missing player would stop the turns. Closing the page or "Terug naar het begin" stay what they were: the seat is reserved for a person who is only away.
- **The seat is marked, not removed.** `left` holds the round the person was in. The ids of the other seats don't move (`seatId` is the position), the seat still counts against the number of seats so nobody else can take it, and the finished round keeps all its players. Taking over a seat that was left is for later.
- **The others carry on with two or more.** The next round is played by the seats that are left, on the same field, and who starts is `round % shapes.length` of those; with fewer than two the room is over: no rematch (`room-over`), the replay and the way out only.
- **The person who left cannot come back.** The same token gets `left` ("Je hebt dit spel verlaten"), so that "Stoppen" means something to the people who stay.
- **A room nobody is in is deleted at once**, as soon as no game waits for the archive and no socket is open; a room in which somebody is left lives its 24 hours as before. The code is free again.
- **Leaving forgets the room on this device** (`clearLastRoom`), and only this way: the header link and the menu keep the offer on the start screen.
- **A question first in a room, none on one screen.** Leaving is for good and the button sits next to "Nog een keer"; "Blijven" has the focus. On `/samen` (and `/bot`) nothing is kept anywhere, so "Stoppen" goes to the start.
- **From a room made from a house, "Stoppen" goes back to the house** and not to the start (see House).
- **No leaving without a connection.** The button is disabled while the connection isn't open; there is no local-only "leave" that would promise a freed seat it can't deliver.
- **The game stays.** The archive is not touched: a game is kept when its round ends, with the tokens of everyone who played it, and stays in their lists.
- **The words:** Stoppen (nl), Leave (en), Ophâlde (fy), and "{names} heeft/hebben het spel verlaten." in place of "even weg" for a seat that left.

## Against the computer

Issue #52, so that you can play when nobody else is there. The levels were in the issue; the characters are an idea from the family, added on 2026-11-28. How it plays and what it was measured against is in [architecture/computer.md](architecture/computer.md).

- **First on one screen, in the app.** The computer thinks on the device, in a Web Worker, so it works without the server being asked anything. It is a pure function of the engine, so that the room server can use the same one later; a computer in a room is the next step. Not chosen: letting the browser of the room's owner send its moves, which stops when that browser closes.
  _Later (2026-12-07, #138):_ a bot in a room thinks on the server, below. On one screen it still thinks on the device.
- **One player against one computer.** Several computers belong to bigger games and rooms, later.
  _Later (2026-12-07, #134):_ replaced by one to seven bots in a game, below. What stays: the first step was one computer on one screen.
- **Three levels:** Makkelijk, Gemiddeld and Moeilijk. Makkelijk takes and blocks a win only part of the time, so that a young child can beat it. Moeilijk can't be beaten on 3 × 3, and the choice says so.
- **Four characters:** Gewoon, Verdediger, Aanvaller and Wildebras. The level is how well the computer plays, the character is what it likes to do. The Wildebras is the "aggressive" one: it threatens and sits right next to your marks, which sets it apart from the Aanvaller. To be tried by the family.
  _Later (2026-12-08, #135):_ with three or more players the Wildebras doesn't sit next to the others' marks (see The Wildebras doesn't sit next to the others' marks with three or more players). The rest stays.
  _Later (2026-12-20, #253):_ there is a fifth character, the Bouwer (see A fifth character, the Bouwer). The rest stays.
- **A fifth character, the Bouwer** (2026-12-20, #253).
  It keeps its marks close together and likes the cell that helps the most of its lines, after the way one of the family won a game as Fort. Under its name: "spaart op en slaat laat toe".
  Why: the name says what you see it do.
  Alternatives: the names jager, spaarder and opper-wildebras; the lines "bouwt één stevig blok" and "kruipt dicht bij elkaar".
- **The Bouwer is an even match for the other characters** (2026-12-20, #253), rather than as close as possible to the game it comes from.
  Why: weights that clump harder picked the moves of that game more often, but lost about two games in three against the others on 15 × 15.
  Alternative: the harder clumping.
- **The Netherlands, Egypt and China play as the Bouwer** (2026-12-20, #253); the first two were Verdediger, China Aanvaller. A world that is going sees it from its next battle.
  Why: polders, pyramids and the Great Wall.
  Alternatives: no country yet; other countries.
- **No character on a field of nine cells,** where it makes no difference.
- **A fixed number of positions, not a time limit,** so that the same random numbers give the same game on every device.
- **Nothing is kept:** like the game on one screen, it is not in the played games or the statistics.
- **One to seven bots in a game** (2026-12-07, #134).
  Players add one to seven bots against the computer, in a room or in a house, each with its own level and character, in five pull requests: #135 makes games of three or more players winnable and limits the players per field, #136 lets stored games and statistics know bots, #137 plays against bots on one screen, #138 puts a bot on a free seat of a room, #139 brings bots into a game from a house.
  Why: the family wants to play with more players than are at home, and the engine already plays for any player on any field; a move with three or more players takes at most a few milliseconds (measured on an Apple M5; Cloudflare not measured).
  Order: the engine first, because several bots were only worth offering once they could be beaten; stored games before any room holds a bot, or the wins of the people in such a game would count as unknown.
  Alternatives: one bot only, as before; several bots only at `easy`.
  _Later (2026-12-08, #135):_ at most four bots for now, below. The rest stays: the five pull requests, their order and the levels and characters per bot.
- **Medium and hard are worth playing against with three or more players** (2026-12-07, #135).
  Measured before: every game of three or more players at `medium` or `hard` was a draw, on every field, because every player blocks a win in one and cut off every line it saw.
  Now, with three or more players, they play for a _strike_, a mark that makes a winning cell for every player, which the others can't all block (`bot-many.ts`, see [computer.md](architecture/computer.md)); with two players nothing changed.
  The target, measured with `scripts/bot-games.ts` in 100 games a row: at least 30 % of games of three or four `medium` or `hard` bots won on 15 × 15 and 19 × 19, at least 10 % of three on 7 × 7, a `medium` bot standing in for a person wins at least 10 % against two `medium` bots on 15 × 15, the levels stay in order with three players, and a move takes at most 5 ms with three to eight players on 19 × 19. All were met; the numbers are in computer.md.
  Alternatives: accept the draws and say so; offer several bots only at `easy`; change when a game ends as a draw (a rule players see, so not without the owner).
- **The target is a share of games won, measured with a script in the repository** (2026-12-07, #135).
  Why: draws are the problem, the script makes the numbers repeatable for the next tuning, and a seeded test in `bot.test.ts` keeps them from slipping.
  Alternatives: a feel test by the family only (not repeatable); the Researcher's script outside the repository.
- **The Wildebras doesn't sit next to the others' marks with three or more players** (2026-12-08, #135).
  Approved by the owner on 2026-12-08.
  It still likes a move that threatens to win, so it stays the most aggressive; with two players nothing changed.
  Why: sitting next to others cuts off so many lines that games of four bots on 15 × 15 were won in 15–18 % of games with it, 18–35 % at a tenth of its weight, and 38 % without, against a target of 30 %.
  Alternatives: keep it with three or more players, and miss the target with a Wildebras at the table.
- **At most four bots in a game, for now** (2026-12-08, #135).
  Approved by the owner on 2026-12-08. Players add one to four bots; #137 puts the cap in.
  A game keeps the limit of players per field, also approved by the owner on 2026-12-08: no cap at seven players, though no game of eight bots was ever won, so people can still fill a big field.
  Why: measured with `scripts/bot-games.ts`, 100 games a row on 19 × 19 with five in a row, three or four `medium` or `hard` bots win 49–100 % of games, five 4–5 %, and six, seven or eight none; `easy` wins 24 % with five, 8 % with six, 4 % with seven and none with eight. A game that nobody can win isn't worth offering.
  Alternatives: one to seven bots, as decided on 2026-12-07, with mostly draws from five; more than four only at `easy`; a cap of seven players in a game, rejected.
- **The page against bots is at `/bot`, and `/computer` keeps working** (2026-12-07, #137).
  The page is "Tegen een bot"; an old link or an installed shortcut to `/computer` shows the same page, and the address in the browser becomes `/bot` without a new history entry.
  Why: the address says the same word as the page in every language (addresses stay Dutch, and "bot" is Dutch), and old links still land on it.
  Alternative: keep `/computer` (no work, but the address names a word the game no longer uses).
- **The first bot after you waits as before, each bot after a bot 0.5 to 0.7 seconds** (2026-12-07, #137).
  The first pause is `thinkingPause` (0.6 to 1 second on nine cells, 0.9 to 1.3 elsewhere); `botPause` gives the shorter one when the move before was a bot's.
  Why: with the full pause four bots take up to 5.2 seconds before your turn, now about 3.4; the first pause lets you see your own move answered, and the shorter ones still show each move, since a shape takes 0.8 to 1 second to be written and may finish while the next one starts.
  Alternatives: the full pause for every bot (up to 5.2 seconds); no pause after the first (the moves run together, and the status line can't say each).
- **Bots that no longer fit a smaller field stay, and Start waits until enough are removed** (2026-12-07, #137).
  "+ Bot erbij" then says "Op dit veld kunnen hooguit {count} spelers.", and Start puts the focus on that sentence instead of starting.
  Why: removing bots by itself would lose choices somebody made; a house does the same with people who are ticked (#135).
  Alternative: remove the last bots.
- **A field takes at most ⌊playable cells ÷ winLength⌋ players, and never more than twelve** (2026-12-07, #135).
  Classic 3 × 3 takes three, 5 × 5 with four in a row six, 7 × 7 with five nine, the pyramid and the plus nine, 15 × 15 twelve. The room refuses more (`POST /api/rooms`), the house refuses an invitation of more (the one who invites counted), and the start screens offer no more, with "Op dit veld kunnen hooguit {count} spelers." under the choice.
  Why: every player can then have as many marks as a win needs, and the numbers are round and easy to explain.
  Alternatives: no limit (eight players on 3 × 3 are a draw after one move); a stricter limit from measured draws, which would change with every tuning of the bots.
- **A number of players that no longer fits becomes the field's most; people ticked in a house stay ticked** (2026-12-07, #135).
  Why: a number is one choice and can be lowered without losing anything; unticking people would lose choices somebody made, so "Nodig uit" says why it sends nothing, as it does when nobody is ticked.
  Alternative: refuse the smaller field.

### A bot in a room

Issue #138, which also finishes #52. How it works is in [architecture/server.md](architecture/server.md), Bots in a room.

- **A bot in a room thinks on the server, in the room, and moves through `play`** (2026-12-07, #138).
  Why: the server is authoritative, its moves can only be legal, and it goes on when any browser closes; it is the second option of #52, which #52 chose to reach once the function was ready.
  Alternative: the maker's browser sending the moves (stops when that browser closes).
- **The pause is kept with the room's alarm, not a timer** (2026-12-07, #138).
  The room's one alarm is set to the earliest of the bot's move, the archive's retry and the room's expiry; the pauses are those of one screen (`botPause` in `shared/bots.ts`).
  Why: an alarm survives the object being evicted, lets the room hibernate between moves, and is its own short invocation.
  Alternative: `setTimeout` (keeps the room awake and is lost on eviction, so it needs a catch-up).
- **Only the one who made the room adds, changes or removes a bot, on a free seat, before the game; at most four** (2026-12-07, #138; four since 2026-12-08).
  After the start the seats stay as they are: bots can't be added, changed or removed, and they stay for every rematch. Everybody else sees the bots as text, and who adds them.
  _Later (2026-12-08, #138):_ "before the game" is until the game itself has started, so the maker can still change or take off a bot while somebody in a full room chooses a shape; the lobby still offers it then, and refusing it would have stopped the maker's page.
  Why: one person in charge, so nobody undoes another; four as on one screen (At most four bots in a game, for now).
  Alternatives: anybody in the room; adding a bot after the start, or on the seat of somebody who left (later).
- **When people leave, bots play their own turns and the game waits at the turn of a person who is away; a rematch needs two people present** (2026-12-07, #138).
  Why: it keeps the rule of today that the game waits for somebody who doesn't come back, and a room never goes on with bots alone.
  Alternative: bots taking over an away person's turns (a way to go on without somebody is for later).
- **A bot goes on the seat that was tapped, and a person on the first seat that is free** (2026-12-08, #138).
  Why: every free seat has "Bot hier", so the bot should land where it was asked for; the seats keep their names and the turn order is the order of the seats, as before.
  Alternative: a bot always on the next free seat, wherever "Bot hier" was tapped (the bot would appear on another row than the one tapped).
- **A seat stays free for a second person while there is none** (2026-12-08, #138).
  The maker alone can't fill the last seat that a second person needs: "Bot hier" goes, and "Eén plek blijft vrij voor een tweede speler." says why; with two people the bots may take every seat that is left.
  Why: starting needs two people, so a room filled by its maker and bots could never start, and nobody could come in to change that; in a room of two seats there is no bot at all.
  Alternative: allow it and let the maker take a bot off again (a room that waits for nobody, with nothing on the screen to say why).
- **A person may choose a bot's shape: the bot takes the first free one** (2026-12-07, #138).
  Why: people choose, bots get what is left, as on one screen; joining with the shape of last time doesn't take a bot's, so nothing moves without somebody choosing it.
- **CPU is measured in the preview, and no limit on `hard` in a room is added** (2026-12-07, #138).
  Why: a room with a bot always has at least three players, where every move took at most 2.2 ms on an M5; whether the Free plan gives a Durable Object 10 ms or 30 s per invocation is unclear in Cloudflare's documentation, so the measurement decides whether anything is needed. The measurement is still to come in #138 and goes in [architecture/server.md](architecture/server.md).
  Alternative: playing `hard` as `medium` in a room.

### Reading a player (#257)

A card "Zo speel jij" guesses which character and level of the computer a person plays like, from their last eight games. How it reads is in [architecture/computer.md](architecture/computer.md), Reading a player.

- **The device keeps its own last eight games and the character is worked out there; nothing goes to the server** (2026-12-22, #257).
  Why: games against bots and on one screen are most of what people play and exist only in the app, so the archive alone would take too long to give a character; keeping it on the device adds no privacy surface and needs no new API. It is lost with the device's storage and not shared between devices.
  Alternatives: reading only the archived online games; a profile kept on the server.
- **The closest existing character and level, no free weights** (2026-12-22, #257).
  Why: readable ("je speelt als een Bouwer") and the bots are already tested for balance.
  Alternative: a personal character with its own weights.
- **The card is on Statistieken, always shown, and says what is still missing; the card on Instellingen is about the kept games** (2026-12-27, #264).
  Why: a child looked for how he plays and found only a card with the same title on Instellingen that holds just the explanation and the erase button; the guess sat on the page of played games and showed nothing before the third game. People look for how they play under statistics, and a card that is absent gives no way to learn it exists.
  Alternatives: keeping it on `/spellen` with only a link; only the explanation without the number; only a new title on Instellingen.
- **First shown to the player, with a bot that plays like them; the player's own country and a squire later** (2026-12-22, #257).
  Why: a small step that shows whether the idea works.
- **On one screen the player says which seat is theirs ("Wie ben jij?"), and "Niemand van ons" is on until they have said** (2026-12-22, #257; the default 2026-12-23).
  Why: the app can't tell who sits where, and a wrong seat would give a wrong character, so nothing is kept until somebody says who they are; Start stays one tap.
  Alternatives: the first seat only (often wrong); not counting games with more than one person.
- **The card is a guess, not a verdict** (2026-12-23, #257).
  Why: from eight bot games the character is read right 60 to 65 % of the time (chance 20 %), 97 % at `medium` and 35 to 48 % at `easy` and `hard`, and people are noisier; the level tells how many wins and blocks are missed, not strength, so it is worded as playing like a bot, and "nog niet zeker" is added at `easy` and `hard`.
  Alternatives: showing the character only at `medium` (hides it for the easy and hard players, most children and strong players); asking for more games.
- **The last eight finished games that can be read, at least three to show anything, marked "voorlopig" below eight** (2026-12-22, #257).
  Why: under three the guess is too poor; a game with fewer than five own moves (three on 3 × 3) says too little.
- **Games with the eraser and the bomb, or with helpers, are not read** (2026-12-23, #257).
  Why: the characters know nothing of tools or helpers and the research did not measure them.
  Alternative: reading their plain marks (untested, so unknown how it reads).
- **The tables a reading compares with are made by a script from bots and kept in the repository** (2026-12-23, #257).
  Why: the numbers are reproducible and a change to a taste or a level shows as a change in them; they pool the fields, which reads `hard` a little worse than one table per field (48 % against 68 % for the character) but keeps the file small.
  Alternative: weights worked out in the app from the games on the spot (nothing to compare with).

## Bom en gum

Every player has one bomb and one eraser per game (#224).
These are the rules the engine keeps (#225); the decisions are of 2026-12-18.

- **A tool replaces your mark** (2026-12-18, #225).
  Why: using one is your turn, so the others can answer it.
  Alternatives: a tool on top of your mark (erasing the blocker and taking its place wins out of nothing), or a free tool with the emptied cell closed for one turn (a new rule to explain, and on 3 × 3 still a first-player win).
- **The eraser takes only another side's pawn** (2026-12-18, #225).
  Why: removing your own never helps, so it would only be a mis-tap.
  Alternative: any pawn.
- **The bomb is aimed at a pawn and also takes your own pawns next to it** (2026-12-18, #225).
  Why: that is its price.
  Alternative: sparing them, which makes it a much stronger attack.
- **A full field is a draw with tools unused, and the early draw waits until the tools are used** (2026-12-18, #225).
  Why: nobody has to pass; teaching "nobody can win any more" about tools is hard to get right, and it must never be early.
- **One of each per player, also with many players** (2026-12-18, #225).
  Alternative: more tools for a player who is ganged up on, which would be a catch-up rule.
- **Offered only on fields of more than 36 cells, as a setting that is off unless chosen** (2026-12-18, #224).
  Why: on 3 × 3 the first player wins with perfect play once both have tools.
- **Games with tools get no move ranks** (2026-12-18, #225).
  Why: "you did not block" is wrong while a player holds a tool.
- **Games with tools count in the statistics like other games, and a tool turn counts as a turn** (2026-12-18, #224).
  Why: they are games the family played, and games with bots count too; a game's length is how often somebody had a turn.
  Alternative: leaving them out or counting them apart, which needs a second set of numbers.
- **No tools together with a helper** (2026-12-18, #225).
  Why: teams only exist in worlds, which have no tools.
- **A bot uses a tool as a last defence** (2026-12-18, #224).
  `medium` and `hard` remove only when the others have two or more cells to win on and one removal takes them all away, the eraser before the bomb; `easy` uses one now and then.
  Why: bots can then play a game with bom en gum, at little cost; looking ahead with tools would nearly double the moves to try in every position.
  Alternatives: no bots in such a game, or bots that never use a tool.
- **`easy` uses a tool 15 times in 100 when somebody else can win, on any line that is about to win** (2026-12-19, #227).
  Why: it is seen now and then without saving `easy` often, and a removal that breaks a line never looks senseless.
  Alternative: any allowed target.
- **An app that can't play with tools is turned away from a room with them** (2026-12-18, #226).
  Why: it would read an erase as a mark and show a wrong board.
  It says in `join` that it can; the server can't show an app from before a new sentence, so the server goes live before the screens that can play.
  Alternative: letting it watch or play with the wrong board.
- **Aim, then a separate confirm button** (2026-12-18, #229).
  Why: a mis-tap can't be undone.
  Alternative: a second tap on the same pawn, where a double tap would drop the bomb.
- **The tools sit in your own name card, and everybody sees everybody's** (2026-12-18, #228).
  Why: who still has a bomb is part of the game.
  With five or more players the cards become a small strip with one bigger card for the player to move, so the buttons stay big enough to tap.
  Alternatives: two large buttons under the board (more room with many players), or tapping a pawn to open a choice.
- **What a removal took stays as ghosts until the next move** (2026-12-18, #230).
  Each removed pawn is a dashed ghost in its shape and colour, and each emptied cell has a dashed edge, for the bomb every cell it reached.
  Why: everybody sees what went.
  Alternatives: blast marks on the empty cells, or only a tint.
- **A removal still fades with less motion or the animations off** (2026-12-18, #230).
  Why: it is something that happened to the field, not decoration.
  Alternative: no fade at all with the animations off, as for a shape that is written, where the pawns would just be ghosts at once.
- **The replay says which tool was used, and a played game counts turns** (2026-12-18, #231).
  A step that removes reads "Zet 12: bom van Sanne, 3 weg" or "Zet 12: gum van Sanne", with every pawn that went for a screen reader; the page of the game says "met bom en gum", counts "beurten" and says why no move is judged.
  Why: a removal is a turn but no move on a cell, and ranks that are missing without a word look like a fault.
  The replay's slider and buttons keep the word "Zet", which counts the steps.

- **The card "Bom en gum" sits under the field wherever one is chosen, except for a world** (2026-12-19, #232): a new room, one screen, against a bot and an invitation in a house.
  On a field of 36 cells or fewer it is shown off and disabled, with the reason; what was chosen is kept for a bigger field.
  A new room remembers it with the field and the number of players, the line that says what a room is made with names it, and "Speel opnieuw" on a played game keeps it.
  Why: nobody should be surprised by the tools, so the line, the lobby and the invitation say it.
  Alternatives: hiding the card on a small field, which hides that the tools exist, or leaving it off "Tegen een bot" until the design shows it there.

## Style guide

The people who make the game need to see its design in one place: all the shapes (and every pair that can play against each other), the tokens, the three looks in light and dark, and the parts of the game in each of their states. It is not for the people who play, so it is **not part of the game's build**. Run it with `pnpm storybook`.

- **Decision: Storybook, not a page of our own.** The same tool as [Blokhut](https://github.com/VincentSmedinga/blokhut), so there is one way of working for both projects.
  A static page would have meant writing a toolbar, a viewport switch and an accessibility check ourselves; Storybook has them (the `viewport` toolbar for a phone and a tablet, the accessibility addon for each story).
  The price is dependency weight: `storybook`, `@storybook/react-vite`, `@storybook/addon-a11y` and its ESLint plugin, all `devDependencies`, so `pnpm install` is a little slower and nothing else changes: Storybook has a config of its own (`.storybook/`, with a Vite config without the Cloudflare plugin), so `pnpm dev` and `pnpm build` of the game are untouched.
  We checked: the game's build is byte for byte the same with and without it, and CI checks that the build holds no Storybook.
- **Not in the game's build.** The stories (`*.stories.tsx`) sit next to the part they show and nothing in the game imports one; Vite only bundles what the entry point imports. The foundation pages that belong to no part (the shapes, the tokens, the buttons and cards) are in `src/styleguide/`.
- **The real mechanism.** The two switches in the toolbar, Thema and Licht of donker, set `data-look` and `data-scheme` on `<html>` with the game's own `applyLook` and `applyScheme`, so the looks are the ones of the game (`src/styles.css`), not a copy.
  The settings story has the game's real controls, which change the same two attributes: the toolbar follows them.
  The tokens page reads `tokens.css` (the colours of both schemes, with their contrast against the page, the same way the tests read them) and the custom properties of the page as the look has them, so a new token shows up by itself.
- **CI.** A `Style guide` job builds it (`pnpm build-storybook`) on every pull request and push to `main`, in parallel with `Checks` (about a minute), and deploys it, as Blokhut does with its Storybook, to an address of its own: a Worker with static assets and no code (`.storybook/wrangler.jsonc`), `tic-tac-toe-ultra-styleguide` for `main` and `tic-tac-toe-ultra-styleguide-pr-<number>` for a ready pull request (CI comments the address; `preview-cleanup.yml` deletes it when the pull request closes).
  It sends `noindex` and none of the game's Content-Security-Policy (`.storybook/public/_headers`), it holds nothing private, and it uses the same Cloudflare token and secrets as the game.
  A draft and a fork only build it.
  It is not in the ruleset yet: add `Style guide` to it by name to make it a condition for merging.

## Animations

The ideas are in issue #31 (the list to choose from with the person who drew the shapes); each one that is picked gets a pull request of its own. The first: **a shape is written, as with a marker, when it is placed** (the person who drew the shapes asked for this one first).

- **One module picks, another plays.** `src/motion/arrival.ts` is pure: from a seed, the number of the move and the number of strokes of the shape it makes a plan (a variant, and per stroke the order, direction, delay and duration).
  The variant of a move is chosen from all variants except that of the move before, and the details are random within ranges, so the same two moves are never written the same way, and the whole chain is a function of the seed: the same seed gives the same game, which is what a test needs and what lets the replay (#16) later write a game as it was written live (the seed would be the game's id). `play.ts` plays a plan with the Web Animations API. No animation library.
- **Only strokes and opacity.** Writing animates `stroke-dashoffset` (the paths have `pathLength="1"`, so a dash of 1 is the whole stroke) and `opacity` of the shape's own paths; nothing changes a size or a position, so it can't repeat the Safari bug of #21. The finished shape is the element's normal style: the animation only hides what is not written yet (`fill: backwards`), so when it ends, or is cancelled, the whole shape is there. That is also how it is cut short.
- **Never holds the game up.** The state has the move at once; the animation lives in the shape's effect. `Board` keeps the plan of every shape that arrived, and the next move does not touch the ones before: a shape that is still being written finishes while the next one is placed.
  This was chosen over cutting it short (the first idea of #31 and the first version of this pull request) because in a replay on fast, a step every 0.3 seconds cut each shape off before it was done; at most a few shapes are being written at once (a shape takes at most a second).
  A shape that leaves the field (a rematch, the replay stepping back) takes its plan, and so its animation, with it.
  A board that is first shown with moves on it, or that jumps over several moves at once (the replay's slider), writes nothing.
- **One time for every shape.** Writing takes 0.8 to 1 second for every shape (steady 0.85–0.95, hasty 0.8–0.9, deliberate 0.9–1.0), however many strokes it has and however long they are.
  The time is picked first and shared out over the strokes by their length (`shapes/length.ts` measures the paths, to the same values as a browser's `getTotalLength`), so every stroke is drawn at one speed, give or take a little hand.
  Before this, each stroke took about 0.35 seconds, so the long fort was much faster than the star.
  The variants differ in how that time is spent: back to back, with the next stroke starting before the last is done, or with pauses.
- **The win colour waits.** The orange patches of a won game used to be there at the first moment of the move, while the winning shape was still being written. When the move that wins was just placed, `Board` gives the patches `data-win-late` and `--win-delay` (the end of the writing), and they fade in over 0.3 seconds then (opacity only). A game first shown won, a replay jumping to the end and switched-off animations show them at once; with less motion asked for they follow a 0.2 second fade.
- **The replay has one speed.** The choice of three speeds (1.6, 0.8 and 0.3 seconds a step) is gone: a step every 1.2 seconds (`STEP_MS`) lets each shape, which takes 0.8 to 1 second, be written and rest a moment before the next. Slower would drag, faster would cut the writing off or pile shapes up.
- **Less motion.** `prefers-reduced-motion` makes the shape fade in (200 ms) instead of being written, and the switch Animaties (Aan, Uit) on the settings page, kept per device, turns every animation off, also for people whose system doesn't ask. Nothing flashes: a shape is written once, over at most a second.
- **Variants of writing so far:** steady (one stroke after the other), hasty (the next stroke starts before the last is done) and deliberate (slower, with a pause between strokes). The stroke order and the direction of each stroke are random. Later ideas of #31 add their own variants next to these.
- **Closed shapes go round, one way or the other.** Starting a circle, an oval or a diamond halfway round the line looked odd (tried in #73 and taken out again), so each of them is one line that is written from one end to the other, with the clock or against it (the plan's `reverse`, 50/50).
  The square is four strokes that follow each other, so the plan goes round it like a hand does: from any of its four sides, one way or the other, every stroke in that direction, which makes eight ways to start (`isRing` in `src/shapes/closure.ts` says which shapes are rings; the choice has a generator of its own, so the rhythm and jitter of the plan are what they were).
  The shapes' drawings and the dash on them are not touched.
- **Decisions for now:** surprises stay small (everything within the cell, at most a second), and no sound.

## Full screen

Issue #55: while playing, a player can give the whole screen to the field: no title, no menu, no wallpaper, nothing but the board, who is to play, the players and the way out. On a phone that is the difference between a field of 7 × 7 that just fits and one that is comfortable, and on a big field it gives the scrolling frame all the room there is. Decided on 2026-10-19.

- **Two layers, and nothing pretended.** (1) A **play mode of our own**: the section that holds the game (`.game`, in the game on one screen and in a room) gets `data-play-mode` and becomes a layer over the page (`position: fixed; inset: 0`, the page colour, safe-area insets for the notch and the home bar).
  It is the same on every device.
  (2) On top of it the real **Fullscreen API** (`layer.requestFullscreen()`, in the tap itself) where `document.fullscreenEnabled` is true: desktop browsers, Android and iPadOS. An iPhone has it for video only, so there the mode is the layer alone and the address bar and tabs of Safari stay; the button doesn't change its label or say "full screen" any differently there.
  A refused request leaves the layer as it is.
  The browser's own Escape ends the real full screen and, through `fullscreenchange`, the mode with it, so there is one thing to leave, not two.
- **What stays on the screen:** the status line with the shape of whoever is to play, the players in a row (small, the one to play underlined and bold: `data-turn`, not only a colour; in the game on one screen the row is only there in the mode, because the status line is all it has otherwise), the connection notice of a room (it moved into the game: `OnlineGame` takes it as `banner`, so it is not left behind the layer), and the button "Sluiten".
  The field label ("3 × 3, drie op een rij") is left out.
  When the game is over the actions come back on the screen, in the mode ("Nog een keer", and "Andere vormen" in the game on one screen), because the next round is what the players want. "Kijk terug" and "Andere vormen" end the mode: the replay and the shape picker are screens of their own (the replay in the mode is a candidate for later).
- **Who has it:** whoever wants it, on their own device, in the game on one screen and in a room. It is never put on anybody and it is not shared: the room doesn't know (a test checks that nothing is sent). **Not remembered:** it is a choice for this game, with a button that is easy to find each time (48 px, next to the field).
- **The button** "Volledig scherm" (`playMode.open`) turns into "Sluiten" (`playMode.close`) with `aria-pressed` and `aria-keyshortcuts="F"`, an icon of four corners going out or in.
  Its accessible name is its visible text, which is why the text changes with the pressed state: a name that stays "Volledig scherm" while the button says "Sluiten" is a mismatch for voice control (WCAG 2.5.3), and "Sluiten, ingedrukt" says the state without a second sentence.
  **F** on the board does the same (not with a modifier, not on a key repeat, not when the focus is elsewhere, so typing in a field never triggers it).
  Both are offered in an installed app too.
  They were first left out there, on the reasoning that an installed app has no browser chrome to hide; but the title and the menu are still in the way of the board, and on an iPhone the home-screen app is where the game is played.
  The layer is the same there, and the real Fullscreen API is asked for wherever `document.fullscreenEnabled` allows it (an installed app on an iPhone has none).
- **A state in the history.** Opening pushes an entry with the same address and `{ playMode: true }`, so back closes the mode and not the game (the swipe back of an iPad or iPhone too).
  Closing with the button, Escape or F goes back through the same entry, so the history is as it was.
  When the game screen goes away while the mode is on (a lost room, "Andere vormen") its cleanup goes back as well; a screen that was left through a link has left the entry behind, which costs one extra back and nothing else (the menu, with those links, is out of reach in the mode anyway).
- **The page behind.** While the mode is on, everything on the page that is not the layer and does not hold it is `inert` (`setAttribute('inert')` on the siblings of the layer and of each of its ancestors, up to `body`, and put back afterwards, leaving alone what was inert already): out of the tab order, out of reach of a pointer and hidden from screen readers, so nobody tabs to a link they can't see. `html[data-play-mode]` locks the page (`overflow: hidden`, `overscroll-behavior: none`) and the layer's own scrolling is only the board's frame.
  Everything is given back when the mode ends, also when the game screen unmounts in the middle.
- **Focus.** On opening the focus goes to the board, to the cell the keyboard was on (the board's one tab stop), unless it was on the board already (F on a cell keeps it there); scrolling for the focus is off, because the frame is put in the middle afterwards. On closing the focus goes back to the button.
- **How big the board is, and the cut-off.** The frame (`.board-frame`) takes all the room the grid gives it (a container of its own size, `container-type: size`) and the board is `max(min(100cqw, 100cqh × columns ÷ rows), columns × --cell-min)` wide: the biggest board that fits both the width and the height, so the cells stay square and a field that fits is **wholly in view without scrolling**.
  The cut-off is the same minimum as outside the mode, **`--cell-min`: 2.75 rem, 44 px**, the size of a finger (and of Apple's guideline).
  A field with more cells than fit at that size keeps the cells at 44 px and scrolls inside its frame in both directions, starting in the middle (again whenever the mode starts or ends); the page itself never scrolls.
  In numbers: 3 × 3 and 7 × 7 (308 px) fit on any phone in portrait; 9 × 9 fits from 396 px; 15 × 15 (660 px) and 19 × 19 (836 px) scroll on a phone in either direction; an iPad in portrait (768 px wide) shows 17 columns, and in landscape about 16 rows, so 15 × 15 fits there and 19 × 19 scrolls a little.
  Smaller cells for a big field on a phone would make every tap a guess, and a zoom of our own would bring a second kind of scrolling; both were left out.
  The field is not capped at `--board-max` in the mode: all the room is what it is for.
- **Orientation.** The layer is a grid: in portrait the bar (status, button, players) on top, the field under it, the actions at the bottom; in landscape (`orientation: landscape`) the field on the left with the whole height and the bar, the players (a column) and the actions on the right (11 to 16 rem).
  It is CSS only, so turning the phone changes the layout and nothing else: no state is lost.
  Nothing in the mode resizes a cell or moves the board while a shape is written (the animations use transforms, opacity and strokes only, and the board's size comes from the frame, never from what is in a cell), so the Safari bug of #21 can't come back.
- **The three looks, light and dark.** The layer paints the theme itself: the look's backdrop (and the paper grain of Getekend) as its own background and a `Wallpaper` of its own as its first child.
  It can't rely on the page behind it: in the browser's real full screen the layer is in the top layer, the page is not drawn at all and the browser puts black behind it (that was the first version: black in every theme).
  What has to be read sits on a **see-through surface**: the field and the row of players are the page colour at 62 % (`--board-surface`, from `--board-opacity`) with what is behind them blurred (`backdrop-filter: blur(var(--board-blur))`, 6 px); Getekend has a faint wallpaper on paper, so it lets more through, 45 % and 2 px (a first try with the same 62 % made the field look like a flat slab on desktop Safari, where the dark paper hides most of the wallpaper), and a look sets the two variables, so the theme shows through as a soft wash of colour and the wallpaper's crisp shapes don't compete with the shapes of the game; the shapes keep the contrast they were tested for because the page colour stays the main part and the blur takes the detail away.
  The same surface is the field's in the page (it was an opaque black slab on a bright backdrop, `.board::before`, a little way round the grid).
  The status line and the button keep the look's own paint (the pill of Speels, the pen of Getekend, the large type of Rustig), with their size taken down to fit a bar.
  The looks needn't change: `PlayMode.css` sits above them for the layout.
- **Screen Wake Lock.** Where the browser has `navigator.wakeLock`, the mode asks for a `screen` lock while it is on (and again when the page comes back from hidden, where the browser let go of it) and releases it when it ends, so a long game doesn't go dark in somebody's hand. Where there is none, nothing happens and nothing is said.
- **Not a keyboard trap.** Escape always works; the one tab stop of the board, the button and the actions are all that is in the tab order.
- **What is checked, and where.** `src/play/playMode.test.tsx` (opening and closing with the button, Escape, the back button and F, the history, `inert` while it is on and not afterwards, focus in and out, the real Fullscreen API and the wake lock with fakes, an installed app (the mode is there too), the end of the game, the replay, English and Frisian), `src/online/OnlineGame.test.tsx` (the room's banner, whose turn it is, nothing sent), `e2e/play-mode.spec.ts` (two browsers, one in the mode and one not, back leaving the mode and not the game, F and Escape, a 15 × 15 field scrolling in its frame at 44 px cells, the real full screen in Chromium) and the stories "Volledig scherm" in the style guide.
  Not checked by a machine: how it looks in Safari on an iPhone (no Fullscreen API) and in Chrome on a phone and a desktop; that is for the pull request to say.

## Scrolling between screens

Issue #76: a new screen opened scrolled down. The page is long on a phone (the footer, the shape picker), a button at the bottom of one view (Start) led to a shorter one (the board), and the browser kept the page where it was, which is now the foot of the page with half of the board. Decided on 2026-10-19, in `src/online/scroll.ts`, once for every screen:

- **A new screen starts at the top**: `navigate()` scrolls to the top after the new screen is on, in the view transition too. A new **view** of a screen starts at the top as well (the picker that becomes the board, the lobby that becomes the game, a game and its replay): they share an address, so the router doesn't see them, and each such view says so with `useScrollToTop(view)`. Nothing else moves the page: not a move, a message, a rematch or a lost connection.
- **Back puts the page back.** The app takes `history.scrollRestoration` into its own hands (`manual`), because the browser restores the place before the screen is drawn (and before a fetched list has its height) and lands halfway.
  Every history entry gets an id in its state; the place of the page is remembered per id (in memory: a reload starts at the top) and put back after the screen is drawn, again as a screen that is still growing gets taller, until the person scrolls themselves or 1.5 seconds have gone by.
  Forward does the same.
  The entry of the full screen mode (no id) is not a screen and is left alone.
- **What is checked:** `src/online/scroll.test.tsx`, a test in `RoomPage.test.tsx` and `e2e/scroll.spec.ts` (a phone: Start shows the board from its top, a link goes to the top, back returns to the place).

## Languages

The game is offered in Dutch (the first language, and the one that is written first), English and Frisian (issue #50); Romanian is written and waits for a reader. More languages (German, French, Spanish, Portuguese, Arabic, Turkish, Hindi, Mandarin and Japanese) are issue #71, which builds on this; nothing here stands in its way. Decided on 2026-10-18; the questions that are Vincent's to answer are listed in the pull request and are marked **unreviewed** where they matter.

- **A dictionary of our own, no library.** `src/i18n/` has one typed object per language (`nl.ts`, `en.ts`, `fy.ts`), a hook `useText()` that gives a function `t(key, values)`, and no dependency. i18next, Lingui and FormatJS were looked at and left out: the app has about 270 texts, no rich formatting beyond plural and a list, and everything a library would add (message extraction, ICU parsing, a runtime of 10 to 40 kB) is something the browser already does (`Intl.PluralRules`, `Intl.ListFormat`, `Intl.DateTimeFormat`, `Intl.NumberFormat`).
  The price is that we write the plural and placeholder handling ourselves (60 lines, tested in `text.test.ts`).
  A text with a plural is one sentence per plural category of the language (`{ one: '{count} spel', other: '{count} spellen' }`), so Arabic's six and Japanese's one fit later without changing the code.
- **Dutch holds the keys.** `nl.ts` is `as const`, and its keys and placeholders become the types: `t('status.won', { name })` is checked by the compiler for a key that exists and for the values it needs, and `Dictionary` (`Record<MessageKey, Message>`) makes a missing or extra key in another language a type error.
- **A missing text is caught by a test, not by a child.** `src/i18n/dictionaries.test.ts` checks for every other language that it has exactly the keys of Dutch (nothing missing, nothing left over), the same placeholders in each text, a plural text where Dutch has one with every plural category the language has (`Intl.PluralRules(locale)`), and no empty text.
  On top of that every screen has a component test in English and Frisian that also fails when a text of the Dutch dictionary is still on the screen (`dutchLeaks` in `src/i18n/testing.ts`: a Dutch text where another language should be), and an end-to-end test (`e2e/languages.spec.ts`) plays a game with two browsers in two languages.
- **Whole texts, never glued together.** A text with a number or a name in it is one sentence per language with `{placeholders}`, in the word order of that language (`'{name} ({shape})'`, `'Zet {step} van {total}'`).
  The words for how many in a row (`drie op een rij`) are texts of their own (`field.inARow.3`); other numbers use `field.inARow.other`.
  The one place where pieces are joined is a row of short notes behind a player's name, with a dash (`Anna (kruis) – jij – niet verbonden`): the dash is punctuation, every word is a text.
  A list of names ("Anna en Bo") is `Intl.ListFormat`.
  A text with an element in it (the room code in bold) is rendered by `<Rich>`, which still starts from one text.
- **What people typed is never translated.** Names go through as they are. A shape's name is a text (`shape.cross`), written as it is said in the middle of a sentence, and `title()` puts a capital on it when it starts one (it uses the language's own `toLocaleUpperCase`).
- **The language is chosen per device, like the look.** A group on the settings page, `Taal` (Nederlands, English, Frysk, each in its own language and marked with its own `lang`), kept in localStorage (`tic-tac-toe-ultra.language`).
  The first time it follows `navigator.languages` (the first one that the game has, `nl-BE` being Dutch), and is Dutch when it is none of ours. `public/appearance.js` sets `<html lang>`, `dir` and the page title before the first paint; `applyLanguage` (`src/i18n/store.ts`) keeps them right when the language changes. `src/i18n/language.test.ts` runs the script and compares what it leaves on the page with the app, so the two can't drift. `dir` is part of the registry (`ltr` for all three) so that right-to-left languages (#71) are one value.
- **The title of the page** is the name of the game in the language: "Boter, Kaas en Eieren Ultra", "Tic-Tac-Toe Ultra" (English; "Noughts and Crosses Ultra" was the other candidate, and the repository is already called Tic-Tac-Toe Ultra) and "Bûter, Tsiis en Aaien Ultra" (Frisian, read by a native speaker).
- **The addresses stay as they are.** `/kamer/BCDF`, `/spel/<id>`, `/spellen`, `/statistieken`, `/samen`: a link that is shared has to work for everybody, and the language is a choice of the reader, not of the link. Only the page changes.
- **The server stays language-free.** Its errors are codes (`room-full`, `shape-taken`, …) and its WebSocket close reasons are codes too; the app turns them into texts (`PROBLEMS` in `RoomPage.tsx`, the keys `problem.*`). The few plain-English bodies of the Worker (`Expected a WebSocket`, `No such room`) are never shown to a player: the app asks `GET /api/rooms/:code` first and reads the status. Nothing on the server changed for this.
- **Dates, numbers and lists follow the language** (`src/i18n/format.ts`): `Intl.DateTimeFormat`, `NumberFormat` and `ListFormat` with the locale of the language (`nl-NL`, `en-GB`, `fy-NL`). Frisian is not known to every browser, so `localeOf` checks `Intl.DateTimeFormat.supportedLocalesOf` and falls back to Dutch (`nl-NL`) where it isn't. The days of the week of the statistics come from the same API, so there is no list of them to translate. Numbers have at most one decimal (`2,3` or `2.3`).
- **Who writes and checks the translations.** Dutch is written by Vincent's family.
  The English and the Frisian are a first version written by Claude; English is easy to read, and Frisian **needs somebody who speaks it to read it before it goes out**.
  Rule: nothing is shipped in a language that has not been read by a person who speaks it.
  To make that true without blocking a merge, every language in the registry (`LANGUAGES` in `src/i18n/language.ts`, and the same flag in `public/appearance.js`) has `reviewed`: a language with `reviewed: false` is not offered in the picker and the browser's language never picks it.
  It is there to read: add `?alle-talen` to any address (`/?alle-talen`), choose the language, and the whole game is in it; once chosen it stays (and stays in the picker), and the style guide's language switch shows every language too.
  **Frisian was read by a native speaker (Vincent) on 2026-10-18, who found nothing to change, so `fy` is `reviewed: true`.** English is `reviewed: true` as well: Vincent confirmed the English texts, the title "Tic-Tac-Toe Ultra" and the names of the shapes in all three languages on 2026-10-18.
- **Romanian (`ro`) is written but not yet read.** The texts in `src/i18n/ro.ts` and the title "X și 0 Ultra" (the Romanian name of the game) are a first version written by Claude (2026-11-07), so `ro` is `reviewed: false` in `LANGUAGES` and in `public/appearance.js`: it is only offered with `?alle-talen`, and on a pull request's preview without it (`isPreview`).
  **It needs somebody who speaks Romanian to read it (the family's contact, to be named) before it goes out**; then both flags become `true`, and the language test that says Romanian is not offered is changed in the same pull request.
  Romanian has three plural categories (`one`, `few`, `other`; the last takes "de": "20 de jocuri"), so every plural text has three sentences. The names of the first twelve shapes are: cruce, cerc, pătrat, romb, stea, plus, asterisc, oval, inimă, fort, valuri, lingou de aur; those of the twenty-four after them (omega to ochi) are a first version by Claude as well.
- **The names of the twenty-four shapes after the first twelve** are a first version by Claude, in all three languages, that nobody has read yet: omega, psi, sigma, pi, krul / curl, mens / person, midden / middle, hangul, kom / bowl, ja / ya, strikje / bow tie, doorn / thorn, pa, alef / aleph, braille, ogham, ankh, oneindig / infinity, driehoek / triangle, maan / moon, bliksem / bolt, druppel / drop, anker / anchor, oog / eye; Frisian: omega, psi, sigma, pi, krul, minske, midden, hangul, kom, ja, strikje, toarn, pa, alef, braille, ogham, ankh, ûneinich, trijehoek, moanne, bliksem, drip, anker, each. They need reading by Vincent, as the first twelve were.
- **The names of the first twelve shapes** are chosen by the person who drew them in Dutch; the English and Frisian names were a first version, confirmed by Vincent on 2026-10-18 (the style guide's page "Vormen" shows all of them in the three languages next to the drawings). English: cross, circle, square, diamond, star, plus, asterisk, oval, heart, fort, waves, gold bar. Frisian: krús, sirkel, fjouwerkant, ruten, stjer, plus, stjerke, ovaal, hert, fort, weagen, goudbaar.
- **The rest that stays Dutch on purpose.** `manifest.webmanifest` (the name and description of the installed app: one file, Dutch, `lang: nl`) and the static `index.html` before the script runs (`lang="nl"`, replaced at once by `appearance.js`). `public/offline.html` is Dutch and has the English and Frisian texts in a small script that reads the same choice, because the service worker serves it without the app.
- **Adding a text.** Write the key and the Dutch text in `src/i18n/nl.ts`, and the same key with the same `{placeholders}` in `en.ts` and `fy.ts` (the compiler and `dictionaries.test.ts` tell you if one is missing), then use `t('the.key', { … })` from `useText()`.
  Outside a component (a function that makes a text), take `t` as a parameter, as `fieldLabel(t, field)` does.
  A story or test that needs a language calls `setLanguage('en')`; the tests start in Dutch (`src/test/setup.ts`), and Playwright's browsers are Dutch too (`locale: 'nl-NL'`).
- **Adding a language.** One line in `LANGUAGES` (id, name in its own language, locale, `dir`, `reviewed: false` until a person who speaks it has read it, then `true` in `LANGUAGES` and in `public/appearance.js`), one dictionary file with the same keys (plural categories as `Intl.PluralRules(locale)` says), the title in `public/appearance.js` and the three offline texts in `public/offline.html`; `dictionaries.test.ts`, `language.test.ts` and the TypeScript compiler check the rest.
  Fonts for other scripts, right-to-left layout and the CSS that depends on a language's length are for #71.

## House

Issue #94, milestone `6 · Huis`. A room is found with its code, and that is all: the people who want to play have to agree somewhere else who makes a room and pass the code on, and nobody can see what the others are playing. A house is the lobby of other games: one place for an evening, where the family sees who is there, starts games together and watches them. Decided with Vincent on 2026-11-08; built in #95 (the house itself), #96 (inviting) and #97 (the games and guests). Removing a person was decided on 2026-11-29 and built in #104.

- **A house is made like a room, and entered with its code or its link** (`/huis/<code>`). Its name is "Huis" (nl), "House" (en) and "Hûs" (fy).
  It sits on the start screen, "Maak een huis" and "Naar een huis", not as a fifth place in the menu: four tabs already fill a quarter of a phone each.
- **The code of a house is digits, six of them.** A room's code is four consonants, so one field on the start screen can tell which of the two a code is, and the person typing it doesn't have to say.
  Six and not four, because a house shows the names of the family and four digits are quickly guessed; six are still easy to read out.
- **A house has no owner.** Everybody in it may do the same.
- **Everybody in a house may remove somebody else** (2026-11-29, #104).
  Why: it fits "everybody may do the same" and needs nothing new to store; a mistake, or a stranger doing it, is undone by coming in again.
  Alternatives: only the person who made the house (the house must remember its maker, and nobody can tidy up without them); only yourself (closing the app already does that, and it doesn't help against a stranger or an old tab).
- **Removing sends a person away, and they may return** (2026-11-29).
  They are told, and their browser doesn't come back by itself; who removed them isn't said.
  Why: it is a tidy-up, for somebody who is in the house and shouldn't be, such as a stranger who got the code or someone's old tab; a ban on a browser is got around by clearing it, and a mistake must be undone easily.
  Alternative: refusing that browser for as long as the house exists.
- **Only somebody free can be removed** (2026-11-29).
  Why: free people always have the house open, so invitations, rounds and held shapes stay as they are; an invitation ends within a minute, after which its people are free.
  Alternatives: removing invited people as well (a "no", or the invitation off); removing everybody, also players an abandoned game leaves in the list for up to a day.
- **A row of the list unfolds to "Uitnodigen" and "Uit het huis halen", with no question before removing** (2026-11-29).
  Why: it is what a click on a person is expected to do, it needs no pop-up menu (the app has none), and removing is two taps and easy to undo.
  "Uitnodigen" goes through "Een spel beginnen", where the field is chosen.
  Alternatives: removing only; a confirmation; a floating menu, designed first.
- **A house lives while people are in it, and a day after the last one left**, as a room lives a day after its last move. A browser that comes back is the same person (its token, as in a room).
- **In a house a name is required.** The field holds the name of last time (as the settings page has it), and can be changed every time someone comes in.
  Two people with the same name may both be there: the second is shown with " (2)" after it, the third " (3)".
- **The shape is chosen in the house, and is unique in it.** Two people in one house never have the same shape, so everybody is a name and a shape from the moment they come in, and a room made from the house takes the shapes it already has: nothing is chosen twice.
  The shape of last time is taken when it is free.
- **Who is there** is the people who have the house open, each free, invited, playing or watching. Someone who closes the app is gone from the list after a few seconds; coming back is coming in again.
- **Inviting.** You choose one or more free players and the field (the same choices as on the start screen) and send it.
  The invited see "<naam> nodigt je uit" with "Speel mee" and "Nee, dank je".
  Next to everyone invited to the same room the house shows how they answered: "Ook uitgenodigd", "Uitnodiging geaccepteerd" or "Uitnodiging afgeslagen".
  _Later (2026-12-07, #139):_ bots can play along as well, see the bots below. The rest stays.
- **An invitation lapses after one minute.** The room starts when everybody has answered or the minute is over, with those who said yes, as soon as there are at least two (the one who invited counts); with fewer the invitation is off, and the one who invited is told.
  The house makes the room and sends everybody to it: nobody types a code. The one who invited holds the first seat and is the room's owner.
- **After a game "Stoppen" goes back to the house**, not to the start screen, for a room made from a house. A rematch in the same room works as in any room.
- **The games of a house** are the games started from it, and only those (a room made with a code elsewhere is not in it): the ones being played, with the names, the shapes and the field, and the ones that were played, with who won and a link to watch it again.
- **A guest watches a game live and can't play.** The players see "<naam> kijkt mee" and a row of the guests by the board, and the house shows the guest as watching.
  A guest can leave at any time, also in the middle of a round, and is never in the stored game or the statistics.
- **The owner of a room can invite a guest for the next round.** A guest who says yes gets a seat from the next round on, with the shape it has in the house (which is free, since the shapes of a house are unique), up to the room's twelve.
  This is the one way to sit down in a room whose game has started (see the seats under Decisions).
  _Later (2026-12-09, #97):_ up to what the field takes (`maxPlayers`), not twelve on every field; see the guest's seat below. The rest stays.
- **A room takes as many guests as want to watch, up to the size of a house** (2026-12-09, #97).
  The cap is the 36 of a house (`HOUSE_LIMIT`), so a full house fits in one room.
  The lobby of a world made from a house (#160) has no guests and isn't among the house's games: there is no game in it to watch.
  Why: watching costs a room nothing but a socket.
  Alternative: a fixed small number of guests.
- **Only the people of the house watch its games** (2026-12-09, #97).
  Somebody without a seat who comes into a room of a house is a guest only when the house knows their browser: it came into the house and wasn't taken out since. Anybody else finds the room full, also with its code or link; a guest also needs a name, which the house always has.
  The house keeps the SHA-256 of the token of the last 200 browsers that came in, and the room asks it (`House.knows`) before it lets a stranger in.
  Why: a house's code is six digits because a house shows the family's names, and a room's four letters are quickly guessed; somebody watching would also be in the house's list, where nobody could take them out.
  Alternatives: anybody with the room's code (the names for whoever guesses four letters); a pass the house hands out for one room when "Kijk mee" is tapped (a message and a step more, for the same people).
- **A guest is somebody on an open socket, nothing more** (2026-12-09, #97).
  When the socket closes the guest is gone; coming back is coming in as a guest again. A guest's shape is the one it brings from the house when no player or other guest has it, and otherwise none.
  Why: a seat is kept for a player who is only away because the turns wait for them; nothing waits for a guest.
  Alternative: keeping guests for a while, as seats are.
- **A guest's seat goes at the end of the turn order, from the next round** (2026-12-09, #97).
  The owner taps "Uitnodigen" next to a guest; the guest has a minute to answer, as in a house (`INVITATION_MS`), and a yes gives a seat after the last one, which plays from the next round on; the round being played stays as it is.
  The owner can only invite a guest with a shape nobody at the table has, while the room has fewer seats than the field takes (`maxPlayers`); a seat that was left still counts. When a yes takes the last seat, the other guests' invitations end.
  Why: the turn order is the order of the seats, so a seat at the end changes nobody else's place; and a field holds only as many players as its rules can make winnable (see Against the computer).
  Alternatives: the first seat that was left (the person who left would be replaced in the replay of earlier rounds); twelve on every field.
- **The played games of a house come from the archive, by an id of the house** (2026-12-09, #97).
  A house gives itself an id the first time it needs one (`archive-id` in its storage), the room keeps it, and every round it hands over carries it in a `house_id` column next to `room_id`; `GET /api/houses/<code>/games` gives the newest 20.
  The house counts the rounds its rooms have stored (`played` in its state), and the app asks for the list again when that number grows.
  Why: a code is used again once a house is gone, so it can't name the games of one house; the archive already keeps the games and their ranks, and the house would only keep a copy.
  Alternatives: the code as the id; the house keeping its played games itself.
- **Whoever starts a game in a house can add bots to it, and they sit after the people** (2026-12-07, #139, part of #134).
  "Een spel beginnen" has a part "Bots" under "Wie speelt er mee?", with the rows and "+ Bot erbij" of the screen against bots, starting without bots; at most four (`MAX_BOTS`), counted with the people against the twelve of a room and what the field takes.
  The room starts as without bots: with at least two people who said yes, the one who invited counted; bots alone never play, and "Nodig uit" with bots and nobody ticked says so and points to Tegen een bot.
  The seats are the one who invited, those who said yes in their order, then the bots in the order of the form, called "Bot" or "Bot 1", "Bot 2" …; after the start nobody adds, changes or removes them.
  Bots are never people of the house: never in "Wie er is", never guests, and never in a world (the countries are its bots).
  Why: the one who invited keeps the first seat as the room's owner, the people keep the order they had, and the bots' numbers follow the form.
  Alternative: mixing bots between the people (nothing gains, and the numbers would jump).
- **A bot's shape is one that nobody in the whole house has, not only in the room** (2026-12-07, #139).
  A new bot gets the first free shape in the order of the shapes, skipping the house and the other bots; the house refuses a bot with somebody's shape.
  Why: shapes are unique in a house, so a bot with somebody's shape would read as that person on the board and in the games of the house.
  Alternative: free in the room only (more shapes, but confusing).
- **The house holds a bot's shape while its game runs, not while it invites; a bot whose shape is taken during the invitation moves on** (2026-12-09, #139).
  Somebody who is free may take a bot's shape during the minute of an invitation: the house then gives that bot the first shape nobody has when it makes the room, and the form does the same while it is open.
  While the game runs its bots' shapes are held like a player's: nobody chooses them or comes in with them, and the shape picker shows them as "kruis, van Bot 1".
  Why: the state names the bots of a running game (`games`), so the picker can say whose a shape is; the bots of an invitation are known only to its people, so holding them would refuse a shape with nobody to see who has it.
  Alternatives: holding the bots' shapes from the invitation on (the state would need to show them to everybody); never holding them (a person and a bot with one shape on the house's list).
  _Later (2026-12-11, #188):_ the shapes are held for as long as the game is alive, also between two rounds, see the next decision. The rest stays.
- **The house holds a bot's shape between two rounds, for as long as its game is alive** (2026-12-11, #188).
  The shapes of the bots of every game the house still knows of that isn't a world are held, running or between two rounds, until the house hasn't heard from the game's room for a day (`isAlive`); at most four per game.
  The state's `games` stays the games being played, to watch; the new `between` lists the bots' shapes of the games between two rounds, one list per game, so the picker says "kruis, van Bot 1" as for a running game.
  Why: shapes are unique in a house and a rematch brings the same bots back, so a shape that was free between the rounds put a person and a bot on one shape; the cost, a bot's shape held for up to a day after the last round of a game nobody plays any more, is small beside 36 shapes and at most four per game.
  Alternatives: a bot that moves on to the first free shape when the rematch starts (its drawing would change between two rounds, and the room would need a way to change a seat's shape); writing the gap into the decision.
  The shapes of the people of a finished round are not held; a person's shape is theirs to change.
- **An invitation says the number of bots in words**: "met één bot" up to "met vier bots", one text per number (2026-12-07, #139).
  Why: it reads as a sentence and every language says its own numbers; there are only four.
  Alternative: a plural text with a digit.
- **Not now:** more than four bots in a game (#134); bots joining a game after it started, or as guests; bots as people of the house.
- **Not now:** a chat and sending emoji; a ban, a "leave the house" button, and removing somebody who isn't free.

## World

Issue #151, milestone `7 · Wereld`. An idea from the family: you choose your country on a map of Europe and the Mediterranean and conquer the countries that border yours one game at a time, each country played by a bot, with three lives; alone, or together in a room or a house. Decided with Vincent on 2026-12-08, from the design and the research; built in #152 to #160. The data and the rules of the graph are in [world.md](architecture/world.md).

- **The world is Europe plus Morocco, Algeria, Tunisia, Libya and Egypt: 47 countries on real borders** (2026-12-08).
  The map is Natural Earth 1:10m, its Dutch point-of-view file, of a pinned release, downloaded and built by `scripts/world-map.ts` (#152).
  Kosovo is a country of its own, and Northern Cyprus (with the UN buffer zone and the British bases) part of Cyprus, Western Sahara part of Morocco, and Crimea part of Ukraine, as the Dutch view has them.
  Gibraltar belongs to Spain; Vatican City and San Marino to Italy, Monaco to France, Liechtenstein to Switzerland, Andorra to Spain, Jersey, Guernsey and Man to the United Kingdom, Åland to Finland and the Faroes to Denmark. Luxembourg and Malta stay countries.
  Russia goes to 60° E, and the Caucasus, the Azores, Greenland, the Middle East and the rest of Russia are land outside the world: drawn, but nobody's.
  Why: Natural Earth is public domain, covers North Africa and has a Dutch view, so the disputed borders are the ones the Dutch government draws; the micro-states are too small to tap or to play as a country; all of Russia makes the map three times as wide, mostly Siberia; Gibraltar to the UK gives a land border Spain–UK of a few kilometres that nobody can see.
  Alternatives: all countries of the world, as hexagons or on a real map; about forty regions; Eurostat GISCO, OpenStreetMap or geoBoundaries (licences with conditions, or only Europe); Kosovo part of Serbia; Northern Cyprus outside the world or part of Turkey; Western Sahara outside the world or a 48th country; Crimea to Russia (Natural Earth's default view); Gibraltar to the UK; all of Russia; the Caucasus in (50 countries, 8 more borders); the Azores in (a map 8 % wider).
- **Each country takes the sea nearest to its coast, computed at build time** (2026-12-08).
  Two countries are neighbours when their land plus sea share an edge (a point doesn't count), over land when their land does and otherwise over sea; the land outside the world claims sea too but is nobody's neighbour.
  That gives 129 borders, every country at least two neighbours, and one connected graph.
  Why: every country, islands too, has neighbours without anything drawn by hand, a border can lie over water, and the map is one mosaic without gaps.
  Alternatives: sea links drawn by hand; sea zones to conquer.
- **The map is projected at build time and shipped as TopoJSON, simplified to 2 km, without islands under 5 km²** (2026-12-08).
  Lambert azimuthal equal-area centred on 10° E 52° N, so areas on the map are true and the app needs no geo library.
  The neighbours and the areas come from the full-detail data, since simplifying removes small pieces of land and can remove a border.
  The map is about 215 kB, 53 kB with brotli, loaded only by the world screen, never in the main script.
  Why: 2 km holds up to about eight times zoom; the app is now 160 kB with brotli, and 1 km would add 33 kB more.
  Alternatives: 0.5 or 1 km with every island (87 to 122 kB with brotli); 3 to 10 km (15 to 38 kB, angular when zoomed in); SVG path strings (more than twice the size).
- **A country's level follows its land area** (2026-12-08): under 55,000 km² Makkelijk (`easy`), up to 250,000 km² Gemiddeld (`medium`), above that Moeilijk (`hard`), 16 / 16 / 15 countries.
  **A fixed table, filled in by the family, gives each country its character** (#153).
  Why: the map shows area, so the size a child sees is the level; by population the Netherlands and Belgium would be Moeilijk and Norway Gemiddeld.
  Alternatives: by population; a table for both; new levels and characters dealt for every world.
  Later (2026-12-10, #177): every map has thresholds of its own, see Asia, a second map, below; these stay Europe's.
  Later (2026-12-20, #253): the Netherlands, Egypt and China play as the Bouwer (Against the computer). The rest of the table stays.
- **The field is chosen per world and is never small** (2026-12-08): only fields of more than 36 cells, 7 × 7 with five in a row by default.
  Why: the bot is perfect on smaller fields, so a country could never be won.
  Alternatives: a bigger field for a bigger country; always 3 × 3.
- **Three lives** (2026-12-08). A lost battle costs the attacker a life, never a country; a draw changes nothing. A world is won when every country is yours, and over when your lives are gone. Whoever takes your last life, a player or a bot country, gets all your countries.
  Why: a lost battle has to cost something or the bots don't matter, but never a country, so an evening's work doesn't disappear; the last life ends a world, so a world can be lost and a game can end; giving the countries to whoever took the last life lets a bot country grow into a harder opponent.
  Alternatives: lives that come back; a world that never ends; your countries going back to their own bots.
- **The map is the screen** (2026-12-08): a full-screen layer with the map, a bar, zoom buttons and a card, and "Lijst" for the keyboard, screen readers and countries too small to tap.
  Chosen over the Designer's recommendation; it costs the most: zoom and pan, a fixed layer, and Lijst for the keyboard.
  Alternatives: the map with a list of neighbours under it (the Designer's recommendation); a list per front with the map only as a picture.
- **Pan and zoom are our own code, without a library** (2026-12-08), about 200 lines.
  Why: none does the step this map needs: moving the zoom into the SVG `viewBox` when a gesture ends, so it is sharp again on iOS, which scales a transformed SVG as a picture.
  Alternative: `@panzoom/panzoom` (3.3 kB), with that step written anyway.
- **One Durable Object class `World` for a solo world and a shared one** (2026-12-08).
  Battles against a bot country are played in the browser, as on `/bot`, and the world checks the finished game with the engine and keeps it in the archive with a `world_id`.
  `worlds` and `world_players` tables in the archive, and `GET /api/worlds`, give "Werelden" in Spellen.
  Why: one place for both, replays and statistics as for any game, and no bot's CPU on the server for every request on the Free plan.
  Alternatives: bots on the server; worlds inside the archive; a solo world only in the browser (no replay, and Safari clears its storage after seven days).
- **Any number of worlds per browser, and two to eight players in a shared world** (2026-12-08; sixteen on Eurasia since #281). "Tegen een bot" shows the world played last, Spellen all of them.
  Why: a family plays more than one world and a world is never deleted, so a limit of one would force an end to a world nobody decided to end; eight players, not the twelve of a room, because eight different starting countries leave most of the 47 to conquer and keep a challenge answerable within a minute.
  Alternatives: one solo world at a time; up to twelve players.
- **Battles are kept, can be watched again and count in Statistieken** like any game with bots, but are shown in their world, not in the list of games (2026-12-08).
  Why: a battle is a game with a bot (#136), and the archive keeps and counts those already; "Kijk terug" is the point of keeping a game; but a battle outside its world is only a game against France, so Spellen lists it with its world.
  Alternatives: kept but not counted; not kept.
- **Between two players only the attacker risks a life** (2026-12-08): the defender who loses gives up only the country. Whoever is away from a running battle for a minute loses it.
  Why: attacking is a choice and being attacked isn't, so a defender who loses gives up the country and nothing more; a battle can't wait for ever for somebody who left, and a loss is the only result the other player can use.
  Alternatives: the loser always loses a life; a battle someone leaves is called off.
- **Together, everybody plays when they like** (2026-12-08). You can attack another player only while they are there; the countries of a player who is away are locked. A challenge not answered within a minute is defended by a bot at the country's level.
  Why: a family is seldom there all at once, so turns would wait for whoever is away; locking the countries of somebody who is away keeps them safe from an attack they can't answer; the challenge, answered by a bot at the country's level when the defender doesn't answer in a minute, keeps the game moving (that battle lapses after ten minutes away, see below).
  Alternatives: taking turns; playing together against the world; waiting for ever.
- **Many draws are a known risk, and the family tries it first** (2026-12-08).
  Measured bot against bot on 7 × 7 with five in a row: Gemiddeld against Gemiddeld 36 draws in 40, Moeilijk against Gemiddeld 29, Moeilijk against Moeilijk 40.
  A level or the default field is data and can change after the family has played a world.
  Alternatives: measuring bigger fields first; countries playing a level below their label.
- **Assumed, until Vincent says otherwise** (2026-12-08): ✕ goes back to where you came from, or to Spellen when there is nothing to go back to; the attacker always makes the first move of a battle (it helps against draws); a battle against a bot that is never finished changes nothing; addresses stay Dutch, `/wereld/<id>`.
- **Not now:** countries outside the 47, maps of other continents or regions within a country; bots that play on the server in a world, or checking a bot's moves for more than being legal; closing a world nobody plays any more (a world is never deleted, like a game); a separate line for worlds on the page Statistieken.
  Later (2026-12-09, #177): Asia is a second map, see below; the rest stays not now.

### Asia, a second map

Issue #177, milestone `8 · Azië`, in five pull requests: #178 the map data, #179 a world names its map on the server, #180 the world screen on Asia, #181 choosing Asia in Nieuwe wereld and playing it alone, #182 Asia in a room and a house. Decided with Vincent on 2026-12-09 (the design) and 2026-12-10 (the map and the issues), from the design and the research. How the maps are built is in [world.md](architecture/world.md).

- **Asia is a second map next to Europe; Europe stays as it is, and every world is played on one map** (2026-12-09).
  Alternatives: Asia as the level after winning Europe; one big world of Europe and Asia (about 90 countries).
- **You pick the map first in Nieuwe wereld, with two tiles ("Europa · 47 landen", "Azië · 48 landen"); the same tiles in a room and a house** (2026-12-09).
  Alternatives: a switch Europa | Azië inside Kies je land; picking a world first, with one world per map and "Je wereld" as a list.
- **All of Russia is outside Asia, and so are Egypt and the rest of Africa: drawn hatched, as land outside the map** (2026-12-09).
  So are the rest of Europe in the frame (Greece, Bulgaria …), Papua New Guinea and Australia; land outside claims sea, as in Europe, and is nobody's neighbour.
  Alternatives: Siberia as an Asian Russia (Russia then on both maps, cut differently); all of Russia in Asia; Egypt on both maps.
- **Turkey, Cyprus and the Caucasus (Georgia, Armenia, Azerbaijan) are in Asia; Turkey and Cyprus are on both maps, with the same name and character** (2026-12-09).
  The characters are one table by code for every map (`characters.ts`).
  Alternative: each country on one map only.
- **Asia has 48 countries** (2026-12-09): Afghanistan, Armenia, Azerbaijan, Bahrain, Bangladesh, Bhutan, Brunei, Cambodia, China, Cyprus, Georgia, India, Indonesia, Iran, Iraq, Israel, Japan, Jordan, Kazakhstan, Kuwait, Kyrgyzstan, Laos, Lebanon, Malaysia, Mongolia, Myanmar, Nepal, North Korea, Oman, Pakistan, Palestine, the Philippines, Qatar, Saudi Arabia, Singapore, South Korea, Sri Lanka, Syria, Taiwan, Tajikistan, Thailand, Timor-Leste, Turkey, Turkmenistan, the United Arab Emirates, Uzbekistan, Vietnam and Yemen.
  Hong Kong and Macau are part of China, and Northern Cyprus, the UN buffer zone and the British bases part of Cyprus, as in Europe.
- **Singapore and Bahrain are countries of their own, as Malta is; the Maldives are left out of the frame, as the Azores are** (2026-12-09).
  Alternatives: Singapore merged into Malaysia and Bahrain into Saudi Arabia; keeping the Maldives.
- **The map of Asia follows Natural Earth's Dutch point-of-view file, as Europe does, except that the Golan Heights go to Syria** (2026-12-10).
  That file leaves the Golan in no country at all (a hole of about 1,194 km²), so the build cuts it from Natural Earth's default file of the same release, pinned by its SHA-256 too, and gives it to Syria; Israel and Syria then border each other over land.
  The rest as the Dutch file has it: Taiwan and Palestine are countries of their own, Kashmir follows the line of control (Aksai Chin to China, Arunachal Pradesh to India), Abkhazia and South Ossetia are part of Georgia, Nagorno-Karabakh of Azerbaijan, Northern Cyprus of Cyprus, the southern Kurils stay with Russia (outside the map) and Abu Musa goes to the Emirates.
  Why: the same rule as Europe, so the borders are those of one source, and no country is a hole.
  Alternatives for the Golan: Israel (Natural Earth's default, de facto file), or outside the map (Israel and Syria then not neighbours); for the other areas, the views of other countries' files: Taiwan part of China (China's and Pakistan's files), all of Kashmir to India or to Pakistan, Arunachal Pradesh to China, the southern Kurils to Japan, Abu Musa to Iran.
- **Palestine has its ISO 3166 code `PSE`** (2026-12-10), where Natural Earth says `PSX`; the build renames it.
  Why: every country is its ISO code, and only Kosovo, which has none, keeps Natural Earth's `KOS`.
  Alternative: `PSX`.
- **Far islands** (2026-12-10): the Maldives, Chagos, Christmas Island, the Cocos Islands, Japan's Ogasawara and Volcano Islands with Minamitorishima, the Spratly Islands and Scarborough Reef are left out and drawn as sea; the Andaman and Nicobar Islands, Lakshadweep, Socotra, the Ryukyu Islands and every island of Indonesia and the Philippines are kept; no islands under 5 km² on the map to draw, as for Europe.
  Why: the far islands would only widen the frame or cut sea; without the Andamans India would lose its sea borders with Indonesia and Thailand.
  Alternatives: keeping the Pacific islands (a frame 91 km wider); dropping the Andamans.
- **Brunei, Mongolia and Timor-Leste may each have one neighbour** (Malaysia, China and Indonesia) (2026-12-10).
  Why: their only other neighbours would be Russia or Australia, outside the map; the test still checks "at least two" for every other country.
  That gives 114 borders, 76 of them over land, by Europe's method unchanged.
  Alternatives: borders added by hand (Mongolia–Kazakhstan, Brunei–Indonesia), drawn as a dotted line; leaving Timor-Leste out (47 countries); merging.
- **Each map's countries fall into three even levels by area: in Asia under 80,000 km² Makkelijk, up to 400,000 km² Gemiddeld, above that Moeilijk (16 / 16 / 16)** (2026-12-09 and 2026-12-10).
  Europe keeps 55,000 / 250,000 (16 / 16 / 15); Turkey is Moeilijk and Cyprus Makkelijk on both maps.
  Why: the size a child sees is still the level, and round thresholds don't move a country when another is added or left out.
  Alternatives: Europe's thresholds for every map (Asia would get 13 / 14 / 21); exact thirds, which change when a country is added or left out.
- **Asia is projected in Lambert azimuthal equal-area centred on 86° E 30° N** (2026-12-10), a frame of 11,236 × 7,360 km, simplified to 2 km as Europe: about 286 kB, 68 kB with brotli, a file of its own loaded only for an Asia world.
  Alternatives: a centre at 22° N (the same borders); an Albers conic (more distortion in Indonesia).
- **Each map has its own maximum zoom: ×32 for Asia, Europe stays at ×16** (2026-12-10).
  Why: Singapore and Bahrain are smaller than a finger at ×16 (13 and 15 px on a phone); ×32 is about as close as Europe's ×16, where the 2 km detail still looks smooth.
  Alternatives: ×16 for both; ×56 (Singapore 44 px, with angular coasts).
- **Asia plays harder than Europe, and it stays that way until the family has played it** (2026-12-10).
  Measured with bots as stand-ins: a player who can't beat Moeilijk reaches about 6 countries in Asia against 11.6 in Europe, and 7 starts in Asia have only Moeilijk neighbours (Bangladesh, Bhutan, Kuwait, Sri Lanka, Nepal, Timor-Leste, Mongolia) against 2 in Europe.
  Why: the difference is in the map's shape, not in the bots; levels are data and can change after the family has played it, as with the many draws in Europe.
  Alternatives: saying on the tile that Asia is harder; four lives in Asia; the Moeilijk countries of Asia defending at Gemiddeld.
- **"Je wereld" in Tegen een bot shows the world played last, on whichever map** (2026-12-10); Spellen shows them all.
  Alternative: one "Je wereld" per map.
- **The Analyst drafts the characters of the 46 new countries, and the family corrects them** (2026-12-10), in #178 until it was built and from then on in the one data file (`characters.ts`).
  Alternative: the family fills in the table first, and the map waits for it.
- **A world names its map, and a world made before it names none and is Europe** (2026-12-10, #179).
  It names it as a code (`europe`, `asia`) in its storage, next to the state of the rules rather than in it, since the rules take the map as an argument; a request, a world and a summary without one are Europe, so nothing is migrated and an app from before keeps making the worlds it did.
  Why: the worlds and the archive's summaries from before stay as they are and still read.
  Alternatives: migrating every stored world and summary to name Europe; the map in the rules' `World`.
- **Assumed by the Analyst and approved by Vincent** (2026-12-10): Europa is the tile chosen first in Nieuwe wereld, and the choice isn't remembered; Turkey or Cyprus stays your country when you switch maps; the end says the map's name for Europe too ("Europa is van jou!" in place of "De wereld is van jou!"); Romanian, which isn't reviewed, gets the new names too, as for Europe.
- **Where the design and #181 differ on the look, the design wins** (2026-12-10, #181), as the Coordinator decided for the milestone.
  "Je wereld" says the map before your country ("Europa · vanuit Nederland"); a world's card in Spellen has the map's name as its title, "Jij vanuit Japan" under it and the field in short ("7 × 7", or the name of its outline); and the end of a world you won shows the small map in your colour, except in the full screen mode, where the field keeps the room.
  Alternatives: the issue's words, "Vanuit Nederland" as before, the field in full ("7 × 7, vijf op een rij") and no map at the end.
- **The tiles "Kaart" draw their pictures from the maps' own files, so Nieuwe wereld fetches both** (2026-12-10, #181).
  Why: the service worker keeps both files with the app's other files, so it costs no extra download after the first visit, and the picture is the real map without a second file to keep up to date.
  Alternatives: a small picture of each map made by `pnpm world-map`; a drawn icon per map.
- **One script builds every map, each from a config of its own, and Europe's files stay byte for byte the same** (2026-12-10, #178).
  Only Asia's countries snap together on import (0.0001°), which the Golan needs to share its edges with Israel and Syria: with snap, Europe's map comes out different, so Europe doesn't snap.
  Alternatives: a second script for Asia; snapping both maps and accepting a new Europe file.
- **A room and a house name their world's map the way a world does, and one without a map is Europe** (2026-12-10, #182).
  The room's settings, its lobby, the house's invitation and its games carry the map as a code; a room, an invitation or a game stored before has none and is Europe, so nothing is migrated and an app from before still makes Europe worlds.
  As in Nieuwe wereld, Europa is the tile chosen first and the map isn't remembered, though a new room remembers one game or a world, the players and the field.
  The invitation keeps the app's buttons "Speel mee" and "Nee, dank je" where the design shows "Ja, ik doe mee" and "Nee", since the issue changes only what the invitation says about the map.
  Alternatives: remembering the map with the room's other choices; the design's buttons for every invitation.
- **Not now:** more maps (Africa, the Americas), which the build and the protocol can take but nobody designed; a world over two maps, or going on from Europe to Asia; a different number of lives, field or level per map; a separate line per map on the page Statistieken.

### Eurasia, a third map

Issue #265, milestone `12 · Eurazië`, in two pull requests: #266 the map's data and #267 playing a world on it. Decided with Vincent on 2026-12-27. How the maps are built is in [world.md](architecture/world.md).

- **Eurasia is a third map next to Europe and Asia; Europe and Asia stay as they are, and a world is played on one map** (2026-12-27).
  Why: worlds that exist, and the choice of a map, don't change.
  Alternatives: Eurasia in place of the two; going on from one map to another.
- **Eurasia has exactly the 93 countries of the two maps, no new ones** (2026-12-27).
  What either map leaves out stays out (the Azores, the Maldives, Chagos, Christmas Island and the Cocos Islands, the Spratly Islands, Scarborough Reef, Japan's far Pacific islands, and what Europe's frame cuts off of France, the Netherlands and Norway: French Guiana, the French Antilles, Réunion, Mayotte, the Caribbean Netherlands and Bouvet Island).
  What is outside both (Africa south of Egypt and Algeria, Greenland, the Americas, Australia, Papua New Guinea) is land outside the world: drawn hatched, claiming sea, nobody's neighbour.
  Alternatives: adding countries that fall in the frame (the Maldives, Greenland); leaving the five North African countries out.
- **Russia is whole on Eurasia** (2026-12-27): one country of 16.95 million km² (the issue expected about 16.4), level hard, with its islands over 5 km² and Chukotka east of 180°.
  It was cut at 60° E on Europe and was outside Asia.
  The build keeps Chukotka: the data cuts it at 180°, so the build moves what lies west of 150° W (Chukotka, Wrangel Island, Alaska) 360° east, and turns all longitudes by the projection's central longitude, since mapshaper silently drops everything past 180° when it projects.
  Alternatives: cut at 60° E as on Europe (a hole where Siberia is); cut at 180° (Chukotka's tip missing).
- **The levels are set anew for Eurasia: under 65,000 km² Makkelijk, up to 320,000 km² Gemiddeld, above that Moeilijk (31 / 31 / 31)** (2026-12-27).
  Per map, so the levels of Europe and Asia don't change; characters and shapes are by code and stay.
  Eleven countries have another level than on their own map: Croatia, Latvia and Lithuania medium to easy, Italy and Poland hard to medium, the United Arab Emirates, Georgia and Sri Lanka easy to medium, Japan, Malaysia and Vietnam medium to hard; Turkey and Cyprus keep theirs.
  Why: round thresholds in the gaps between the 31st and 32nd and the 62nd and 63rd country (64,939 and 66,291 km², 313,431 and 327,886 km²), the same rule as on the other maps.
  Alternatives: each country keeps the level of its own map (two scales on one map).
- **The borders between the halves are found by the method of every map and none is made by hand** (2026-12-27): two countries are neighbours when their territories share an edge, over land or over sea.
  That gives 256 borders, 171 of them over land: Russia with Kazakhstan, China, Mongolia, North Korea, Georgia and Azerbaijan, Egypt with Israel and Palestine over land, Russia with Japan over sea.
  Only Brunei and Timor-Leste have one neighbour (Malaysia and Indonesia), since Mongolia now borders Russia too.
  A few sea borders differ from the maps': 17 are new (Lithuania and Sweden, for one) and three of the old ones are gone (Italy and Libya, Romania and Turkey, Russia and Sweden), since the sea is shared out afresh among the countries on the map.
  Lithuania and Sweden are new neighbours that shared a primary shape (`goldbar`), which #267 settled (below).
  Alternatives: borders added by hand; the sea of Europe's and Asia's maps.
- **One projection and one file: Lambert azimuthal equal-area centred on 80° E 45° N, a frame of 15,069 × 10,951 km** (2026-12-27), simplified to 2 km without islands under 5 km², as the others: 475 kB, 112 kB with brotli, built in about ten seconds with the other two.
  Centres tried gave frames from 13,107 × 11,961 km (100° E 40° N) to 16,117 × 10,479 km (60° E 50° N); 80° E 45° N, 15,069 × 10,951 km, keeps the frame nearest to the estimated 17,000 × 10,000 km and the centre nearest the middle of the land, at the price of a frame 5% larger in area than 100° E would give.
  Alternatives: another projection; a coarser map; a Designer first.
- **Lithuania's primary shape becomes `thorn` (`LTU: ['thorn', 'bowtie']`), Sweden keeps `goldbar`** (2026-12-27, #267, decided by Vincent).
  Why: a world on Eurasia can't have two neighbours play with the same shape as their primary, and the two are neighbours over sea there; `thorn` is a primary of no country on Eurasia that borders Lithuania, and `shapes.test.ts` now checks the neighbours of all three maps and the spread.
  This changes Lithuania on the Europe map too; its secondary shape and Sweden's two stay.
  Alternatives: Sweden changes instead; a shape rule per map.
- **The maximum zoom of Eurasia is ×64** (2026-12-27, #267): The frames are 6,384 km wide for Europe, 11,236 for Asia and 15,069 for Eurasia, so at the maximum zoom the screen shows about 400 km of Europe (×16), 350 km of Asia (×32) and 235 km of Eurasia (×64): its smallest countries (Singapore, Bahrain, Malta, Luxembourg) are then at least as large as on the other maps at theirs.
  Alternatives: ×32 (a screen of 470 km: Singapore and Bahrain smaller than on Asia), ×128 (the 2 km detail of the map would show).
- **Name: "Eurazië" in Dutch, "Euraazje" in Frisian, "Eurasia" in English; the map's label says "De kaart van Europa, Azië en Noord-Afrika."** (2026-12-27); Vincent read the Frisian on 2026-12-27 and changed the name from "Eurazië" to "Euraazje".
  Why: the five North African countries are on it too, so the label says what is on it.
- **Assumed, until Vincent says otherwise** (2026-12-27): one to eight players, three lives and the same fields as on the other maps, and a world is won when all 93 countries are yours; the start difficulty is computed from the map (25 easy, 35 medium and 33 hard starts); Europa stays the tile chosen first; a country you chose stays when you switch map and it is on that map too.
- **Not now:** more maps (Africa, the Americas); a world over several maps; a different number of lives, field or level per map; a separate line per map on the page Statistieken; changing a character or a shape.

### Squires, a team in a battle

Issue #194, milestone `9 · Schildknapen`: a conquered country that helps its leader in a battle, so a battle becomes a team game. The engine comes first (#195); the rules of a world, the server and the screens build on it. Decided with Vincent on 2026-12-11, from the specification and a measurement of 2 against 2 on 7 × 7 with five in a row. What the engine has is in [game-engine.md](architecture/game-engine.md).

- **A side is one shape with two controllers, not two players** (2026-12-11, #195).
  A side can have a helper: it has no id and no shape of its own, its marks carry the shape of the side it helps.
  Why: the marks of leader and helper then form lines together, a win belongs to the side, and everything that works per player (`canStillWin`, `completesLine`, the tactics, `chooseMove`, the analysis, the statistics) keeps working per side.
  Alternatives: a shape per player with a rule that two of them are one team (a new idea of who wins and what a draw is in every one of those places, and a line of two shapes would not count).
- **The config says which sides have a helper (`helpers`) and a move says that the helper made it (`helper: true`), both optional; no flag is the leader** (2026-12-11, #195).
  Why: every stored config and move stays valid and reads as it was played, a stored move says who made it, and a flag that doesn't match the seat is refused (`not-your-turn`), so a room, which never has a team, refuses it too.
  Alternatives: working out who made a move from the turn order only, so a move says nothing about its maker.
- **The sides take turns in the order of `players`, and a side's own marks alternate leader, helper, leader, helper, so every side makes as many marks as it would without a helper** (2026-12-11, #195, to confirm by Vincent).
  Why: a measurement of 2 against 2 on 7 × 7 with five in a row found no reliable difference between the two ways of ordering the controllers when each team has the same number of marks, while a team that moves twice in a row changed the result a lot (a defender first and attacker first gave very different wins).
  Alternatives: the defender moves once a round in 2 against 1.
- **The summary of a side counts the leader's moves only** (2026-12-11, #195, to confirm by Vincent).
  Why: a person's accuracy should not depend on a bot's play.
  Alternatives: counting both.

Issue #196: the rules of a world (`shared/world/rules.ts`). What they do is in [world.md](architecture/world.md), Rules.

- **A person names a conquered country a squire, any number; a bot country starts with none and gets squires only by taking a player's countries, all of them with a last life** (2026-12-11, #196).
  Alternatives: every conquered country automatically; at most three; groups of bot countries from a fixed table; a neighbour that helps.
- **Each attack has one helper per side: the attacker's own choice (or none), and a bot country's strongest squire; when a squire is attacked, it is the helper and its holder plays for the win** (2026-12-11, #196).
  Alternative: the strongest squire always.
- **Squires help only against bot countries; between players nothing changes** (2026-12-11, #196).
  Why: a duel between people stays fair and simple.
- **Only the leader loses a life, a draw changes nothing** (2026-12-11, #196).
  Why: a squire has nothing to lose, so nobody is punished for using one.
- **A squire plays at the level of its own country, and like a country plays: the leader's character for a bot, its own for a person** (2026-12-11, #196).
  Why: a measurement of 7 × 7 with five in a row found that a helper that blocks first cuts its own team's wins (a hard attacker against a medium country wins 40 % alone and 9 % with such a helper), while a helper that plays like any bot is as good as playing alone; and the skill of the helper decides a game more than its role: a stronger squire than the opponent's gives 10 to 30 points of wins, so the attacker's choice matters.
  Alternative: a helper that blocks first.
- **No way to take the name back** (2026-12-11, #196).
  Why: naming costs nothing; one route and one button less.
  Alternative: a button on the card.
- **The strongest squire on a tie is the one with the lower country code** (2026-12-11, #196, to confirm by Vincent).
  Why: the answer is the same every time, for the server, the app and a replay.
  Alternatives: the larger land (the rules have only the level); the one named first.
- **A name is one flat list in the world, the owner says whose it is, and a name is dropped when its country changes hands; a world stored before has none** (2026-12-11, #196).
  Why: nothing is migrated, a country that changes hands is plain land of its new owner until they name it, and the same list needs no second place that can disagree with the owners.
  Alternative: a list per player.
- **A battle keeps its helpers only when there are any** (2026-12-11, #196).
  Why: a battle without helpers is stored exactly as before, so older battles and every test of them read as they did.
  Alternative: always keeping `helpers` with two nulls.

Issue #197: the server (`server/world-session.ts`). What it does is in [server.md](architecture/server.md), Worlds.

- **An attack without a `helper` field is the old attack: no helpers on either side** (2026-12-11, #197).
  Why: an app that was left open, or one that is not updated yet, cannot play a helped battle, and with this it never meets one; the new app always sends the field.
  Alternatives: refusing such an attack; the server giving helpers to every attack.
- **The helpers of a battle are fixed when it begins** (2026-12-11, #197).
  Why: in a shared world a squire may change hands while a battle goes, and the moves handed in must be read with the helpers they were played with.
  Alternative: reading the world as it is at the hand-in.
- **The server checks a team game as it checks any: legal moves with the right flags, a finished game, the winner's side** (2026-12-11, #197).
  Why: the battles against bots are played in the browser and the server never knew that a bot made them (World).
  Alternative: bots on the server.
- **A kept battle names the helper of each side on its stored player, and the world's list of battles says who helped** (2026-12-11, #197).
  Why: the replay and the page of a game need to say who played, and a game without helpers reads exactly as before.
  Alternative: naming the helpers only in the config, so the stored players say nothing about them.

Issue #198: the first screen, a battle with squires. What it does is in [world.md](architecture/world.md), A battle, and [board.md](architecture/board.md), A helper's marks.

- **Two sides in two colours: each side has one shape, and a helper's marks are in its leader's shape, smaller (84 %) and dotted; a line of both counts together** (2026-12-11, #198).
  Why: the contrast tested for the shape's colour (`palette.test.ts`) holds for the helper too, and the lines and the win are the side's, as the engine has it (#195).
  Alternative: four shapes, a shape per player.
- **Who played is always also in words** (2026-12-11, #198).
  Why: a dotted, smaller mark is less visible, so each cell is named with who made it ("Rij 2, kolom 2: kruis, Duitsland, schildknaap van jou"), the status line says whose turn it is by name, and the side to move is told by a tint and a thick line, not by colour alone.
  Alternative: the dots alone.
- **The groups of the two sides only show when a side has a helper; a battle without helpers keeps the screen it has** (2026-12-12, #198).
  Why: nothing changes for a battle against a country without squires, and the existing tests and what people know stay as they are.
  Alternative: groups in every battle.
- **A helper that makes the line is named in the result with the field's own words** (2026-12-12, #198).
  Why: a world's field is not always five in a row (a field of your own is allowed), so "Duitsland maakte de vijf op een rij" takes its row from `rowLabel` ("de drie op een rij", "de zes op een rij") instead of saying five.
  Alternative: always "de vijf".
- **The app always sends `helper` with an attack, `null` until a squire can be chosen** (2026-12-12, #198, then #200).
  Why: no field at all is an app from before squires and gets a battle without helpers (#197); `null` is "alone" and lets the server give the defender its helper.
  Alternative: sending the field only when a squire is chosen, so nobody would meet a defender's helper until #200.
  Later (2026-12-12, #200): `null` is now only the choice "Niemand", or having no squire; the rest still holds.

Issue #200: choosing your squire on the card of a country. What it does is in [world.md](architecture/world.md), Choosing a squire.

- **The strongest squire is chosen for each attack and you may change it, or attack alone** (2026-12-11, #200).
  Why: a measurement of 7 × 7 with five in a row found that an attacker who chooses a stronger squire than the defender's wins 10 to 30 points more, so the choice is a real one; and a squire of an easy country given to a side that would draw raises its wins (medium against easy: 3 % draws alone, 49 % with a helper on the defender's side), so "Niemand" must stay possible.
  Alternative: always the strongest.
- **A choice is for one card: another country, or putting the card away, goes back to the strongest, and so does "Nog een keer" after a draw** (2026-12-12, #200).
  Why: the choice is not kept from one attack to the next, and every attack then starts the same way.
  Alternative: "Nog een keer" with the squire of the battle before.
- **In the sheet the arrows move through the radio group, Enter, space or a tap chooses and closes it, and Escape or "Sluiten" leaves the choice as it was** (2026-12-12, #200).
  Why: one tap chooses, and moving through the list with the keyboard chooses nothing yet.
  Alternative: radio buttons with a button "Kies" under them.
- **A refused squire is said on the card, over the map as the world is now** (2026-12-12, #200).
  Why: the card is where the choice is made again; the other refusals keep their page of their own.
  Alternative: the page "Dit mocht niet" of the other refusals.
- **The card of a bot country says who helps it in this attack, "Polen helpt Frankrijk.", unless it names that helper already** (2026-12-12, #200).
  Why: with several squires, or when you attack a squire itself, the player could not tell from the list of squires who plays.
  A bot country with one squire says "Frankrijk heeft een schildknaap: Polen." on its card (#199), so the sentence is left out there.
  Alternative: always the sentence, which says the same thing twice.

Issue #199: naming a squire and seeing who is whose. What it does is in [world.md](architecture/world.md), The world screen.

- **A squire is shown by its leader's colour with dots and a dashed line to its leader, and in words everywhere** (2026-12-11, #199).
  Why: the map must tell squires apart without colour, and a screen reader needs the relation.
  Alternative: a small badge on every squire.
- **You are asked once after a win, and the card can do it later** (2026-12-11, #199).
  Alternative: every conquered country becomes a squire by itself.
- **With several lines from one leader only the longest has the pill "schildknaap"** (2026-12-12, #199).
  Why: the lines of neighbours end close together, so their pills would lie on each other.
  Alternative: a pill on every line.
- **No line is drawn to a leader whose own country somebody else holds by now** (2026-12-12, #199).
  Why: the line goes from a squire to the country its leader began in or, for a bot, is named after, and that country shows somebody else then; the card of the squire and Lijst still say whose it is, and that country's card lists no squires for its old bot.
  Alternative: a line to another country of the leader, chosen by some rule nobody would know.

Issue #201: reading a battle with squires again. What it does is in [replay-and-games.md](architecture/replay-and-games.md), Battles with squires.

- **The replay says each move in words, "Zet 6: Duitsland, kruis, rij 2, kolom 4", also the last one above the result** (2026-12-12, #201).
  Why: a dotted, smaller mark is less visible, and a replay has no one who saw it happen.
  Alternative: the words only in the names of the cells.
- **Only the replay straight after your own battle says "Jij"; the page of a played game calls you by the name you typed, or your shape** (2026-12-12, #201).
  Why: the page has a link that anyone can open, and a stored game doesn't say who is looking.
  Alternative: "Jij" everywhere, which is wrong for everybody else; asking the world who the browser is, for this word alone.
- **On the page of a battle with squires the two groups take the place of the list of players** (2026-12-12, #201).
  Why: the groups say the same and more, who helped and how each country plays.
  Alternative: both, which says every country twice.
- **The summary says of a side whose helper moved that the helper is not counted, "Duitsland telt hier niet mee."** (2026-12-12, #201).
  Why: the counts are the leader's alone (#195), and without a line they look like the side's.
  Alternatives: no line, so the counts look like the side's; counting both, which #195 decided against.

## Sixteen players on Eurasia (#281)

- **A world takes up to sixteen players on Eurasia, eight on Europe and Asia, permanently** (2026-12-28, #281).
  The most depends on the map (`worldPlayersMax`), not on a constant.
  Why: the countries leave room for sixteen starts that touch no other start only on Eurasia (any set of such starts can still be completed to at least 20: random orders, 20,000 tries, worst 20; Europe 9 and Asia 10, which is why they stay at eight); nothing is gained by taking it away after the party.
  Alternatives: twelve everywhere (the room's limit, a smaller change); raising `PLAYER_LIMITS` for every game (changes every game's field rule and bots).
- **A world's room is not limited by its field or by the room limit of twelve** (2026-12-28, #281).
  Why: its battles are between two players and the field only decides how they play; the 7 × 7 field of a world would otherwise cap its room at nine.
  A world played alone is still one player, together at least two.
  Left out: more than twelve in an ordinary game, bots in a world, more than sixteen, raising Europe and Asia, teams or splitting sixteen over two worlds.

## An easier world (#280)

- **A world can be made easier: its Moeilijke countries play as Gemiddelde ones** (2026-12-28, #280).
  The choice is the checkbox "Makkelijkere wereld", unticked by default, where a world is made (Nieuwe wereld, a room for a world, a house's invitation); it is stored on the world as `easier` and never changes, and every place that needs a country's level asks `playedLevel`.
  Why: the family plays a big world today and the hard countries (Russia, China) make it too hard; the smallest change that surprises no world from before, and a stored choice can't change under a running world.
  Alternatives: every country Makkelijk (too easy to be a game, said the owner); more lives; a constant that makes every new world easier (a pull request to switch off).
  Left out: easy countries, more lives, a weaker squire rule, changing a world after it is made.

## The rules of a world

Issue #153, part of #151. How they work is in [architecture/world.md](architecture/world.md), Rules.

- **A country held by a bot country is defended by that bot country, with its level and character** (2026-12-08, #153).
  A country France has taken plays as France, at France's level.
  Why: the bot country grows as one opponent, and a big country that takes small ones makes them harder to win back.
  Alternatives: the country's own level with the holder's character; the country's own level and character whoever holds it.
- **One battle going on per attacker: a new attack takes the place of one the attacker never finished** (2026-12-08, #153).
  Why: a battle against a bot that is never finished changes nothing (#151), and a battle left behind would otherwise keep its country busy for ever.
  Alternatives: refusing a new attack until a time-out ends the old one; several battles at once.
- **A player who is defending in a battle can't attack until it is over (`busy`)** (2026-12-08, #153).
  Why: a player is in one battle at a time, so their countries change hands only through that battle, and a last life never takes away a country that is being played for.
  Alternative: letting them attack, and a country changing owner in the middle of its battle.
- **A player who no longer owns a country is out, the same as a player without lives** (2026-12-08, #153).
  It happens to a player who loses their last country while defending, which costs no life; their lives stay as they are, and the world is over once nobody is in.
  Why: a player without a country borders nothing and could never attack again, and a shared world whose last player in was left like that would never end.
  Alternative: giving such a player a country back, which would need new rules.
- **The days of a world are calendar days in the Netherlands, from the day it began to the day it ended: 0 on the same day** (2026-12-08, #153).
  Why: as Statistieken counts days; a world begun on Monday evening and won on Tuesday morning took a day, not none.
  Alternatives: whole periods of 24 hours; counting the first day too (1 on the same day).

## A world played together

Issue #158, part of #151. How it works is in [architecture/server.md](architecture/server.md), Worlds, Together.

- **A battle between players that somebody loses by being away keeps no game, and its battle in the world has no game id (`null`)** (2026-12-09, #158).
  Why: the game didn't finish, a game that isn't finished is never kept, and the ranks of a kept game come from its moves, which would show no winner.
  Alternatives: keeping the unfinished game with a stored winner; a battle without a place in the world's list.
- **The bot that stands in for a player who didn't answer is played out in the attacker's browser, and its battle lapses, changing nothing, once the attacker has been away from the world for a minute** (2026-12-09, #158; the minute is ten minutes since 2026-12-20, see below).
  Why: the defender is busy for as long as the battle is on, so an attack that is never handed in would keep them from attacking for ever; a minute is the same as for a battle in a room.
  Alternatives: no lapse; freeing the defender at once, which lets a country change owner in the middle of its battle (#153 decided against it).
- **The minute of that lapse became ten minutes, and the page says at once that the battle is gone** (2026-12-20, #251; replaces the minute of the decision above).
  Why: a locked screen or a short interruption should not cost a battle, and the page used to say so only after the game was won; the cost is that the defender can stay busy for up to ten minutes (`STAND_IN_AWAY_MS`).
  The minute for answering a challenge and the minute away that loses a battle in a room stay as they are.
  Alternatives: one minute with only the message (frees the defender sooner, still drops a battle for a short interruption); no lapse (the defender can stay busy for ever); taking a late result in anyway (a country could change owner after it was freed, which #153 decided against).
- **A battle in a room that the room never reports on lapses, changing nothing, a day after the room was made** (2026-12-09, #158).
  Why: the report is one call between Durable Objects, and one that fails (a deploy in the middle of it) would otherwise keep both players busy for the rest of the world; a day is as long as an untouched room lasts, and a battle with somebody away ends in a minute anyway.
  Alternative: the room keeping its report and trying it again, as it does with a game for the archive.
- **A player with a challenge waiting or a battle against a player going on can't attack (`busy`); only a battle against a bot is replaced by a new attack** (2026-12-09, #158).
  Why: the other player is waiting for or playing that battle; dropping it would leave them in a room or a challenge that counts for nothing.
  Alternative: a new attack replacing it, as it replaces a battle against a bot.
- **A world's room seats its players by the SHA-256 of their token and hashes the token they join with** (2026-12-09, #158).
  Why: a world keeps only hashes, so it has no token to hand the room.
  Alternative: the world keeping each player's token while a challenge waits.
- **The minute away from a room runs from when the room is made, and a room that can't be made turns the challenge into a battle against a bot** (2026-12-09, #158).
  Why: a battle nobody comes to ends after a minute (the attacker loses), and a defender who said yes is never left waiting.
  Alternatives: a clock that starts only when somebody has joined; refusing the answer.
- **Attacking and handing a battle in stay HTTP; who is there, the challenges and `defend` go over the world's WebSocket** (2026-12-09, #158).
  Why: a world played alone needs no socket (#154), and the challenge and the room's code have to reach a player without them asking.
  Alternative: everything over the socket.
- **The open attack in the world's socket state is the whole attack that `POST .../attacks` answered** (2026-12-20, #250).
  Why: the state can reach the page before that answer and is all a page loaded again has, so a battle built from half of it (without its helpers) was refused when handed in.
  Alternative: the page preferring the HTTP answer, which leaves a battle taken up again incomplete.

### From a room (#159)

How it works is in [architecture/server.md](architecture/server.md), A room for a world, and [architecture/world.md](architecture/world.md), Together.

- **The room makes the world, not the app** (2026-12-09, #159).
  Why: a world needs every player's token to know them later, and only the room has them; the app of one player must never see another's.
  Alternative: the first seat's app calling `POST /api/worlds` with the others' tokens.
- **From "Start de wereld" the lobby is closed, and it opens again when the world couldn't be made** (2026-12-09, #159).
  Why: making the world takes a moment, and a country or a shape changed in that moment would differ from what the world was made with.
  Alternatives: making the world inside one storage transaction (a Durable Object can't call another inside one); refusing the start for good after a failure.
- **A room for a world takes no bots** (2026-12-09, #159).
  Why: in a world the bots are the countries; a bot as a player has no rules yet.
  Alternative: bots as players who attack by themselves, which nobody designed.
- **The world's address takes the room's place in the history** (2026-12-09, #159).
  Why: the room has nothing left to do, and going back to it would send you to the world again.
  Alternative: a new history entry, with a room page that bounces.
- **A player who typed no name is called by their shape in a world** (2026-12-09, #159).
  Why: a room allows no name, and the world's sentences ("Sanne valt België aan!") need one; `sharedWorldSchema` takes an empty name for it.
  Alternative: asking for a name before a world can start.
- **Who is there is said in sentences under the bar, and the lobby shows the chosen countries on a small map** (2026-12-09, #159).
  Why: the issue asks for the sentence "Sanne en Ties zijn er. De landen van Mia zijn op slot."; the small map is the design's, so that a taken country shows as theirs before the map is opened.
  Alternative: a key with one chip per player.
- **What a bot did for you while you looked at the map is said on the map, not on a screen of its own** (2026-12-09, #159).
  Why: you played nothing, so there is no battle screen to end; a line that stays until your next attack is enough.
  Alternative: a result screen that takes the map away.

### From a house (#160)

How it works is in [architecture/house.md](architecture/house.md), Inviting to a world.

- **A house's invitation to a world makes a room that is the world's lobby, and the world is made by that room as in #159** (2026-12-09, #160).
  Why: the house already makes a room with every seat taken, and the lobby of #159 already holds the countries, the start and the making of the world; a world of its own for the house would copy it.
  Alternatives: the house making the world itself (it has the tokens, but no country for each person); a room of one game that turns into a world.
- **Once the room has made the world, its people are free again in the house** (2026-12-09, #160).
  Why: a world goes on for days, and keeping them `playing` for a day after the lobby (a round's rule) would keep them from inviting while the world's own battles run elsewhere.
  Alternative: `playing` until the world is over, which the house can't know.
- **A world invitation takes at most eight people, the one who invites counted, and a field of more than 36 cells** (2026-12-09, #160).
  Why: the rules of a world (`WORLD_PLAYERS`, `isWorldField`); the message is refused otherwise, as for a field's most.
  Alternative: leaving it to the room, which would refuse only after the invitation had run.

- **The house lists the worlds its people started, and the app asks each world how it goes** (2026-12-09, #160).
  Why: the house knows a world's id, field and players from its invitation, but a world goes on for days without the house; asking `GET /api/worlds/:id`, which anybody with the id may, needs no new report from the world to the house.
  Alternatives: the world reporting its end to the house that started it (a new call between Durable Objects and a house id kept in every world); the house asking the archive's summaries.

### Beginning apart (#258)

How it works is in [architecture/world.md](architecture/world.md), Rules and The world screen, and [architecture/server.md](architecture/server.md), A room for a world.
Decided with Vincent on 2026-12-22.

- **In a shared world nobody may begin in a country that borders another player's country, over land or over sea** (2026-12-22, #258).
  Why: an attack already works over sea, so otherwise a player could be attacked on the first move.
  Alternative: land borders only.
- **A blocked country is hatched and can't be chosen, and its card says why** (2026-12-22, #258).
  Why: the player sees at once what is possible and why, with no refusal after a tap.
  Alternatives: leave it choosable and refuse afterwards; hide it.
- **No extra rule for a dead end** (2026-12-22, #258).
  Why: with at most eight players on maps of 47 and 48 countries it is very unlikely, and any seat can change its pick; the lobby only says that no country is left for a seat.
  Alternative: refuse a pick that would trap a later seat, which is complex for a case that hardly occurs.
- **The server decides simultaneous picks, in the order it receives them, with the refusal `country-near`** (2026-12-22, #258).
  Why: the server is authoritative.
- **The rule applies when choosing and when a world is made, not to worlds that exist** (2026-12-22, #258).
  Why: nothing is migrated, and a player in a running world can't be moved.

### The advice (#274)

How it works is in [architecture/world.md](architecture/world.md), The advice. It shows nothing yet: #275 shows it.

- **Advise a country you are likely to win, then the one that opens the most** (2026-12-27, #274).
  Why: the map already shows the level, so the advice must add what it can't, what the conquest opens.
  Alternatives: the easiest country only, which adds nothing; the cheapest route to all countries, which is large and hard to explain.
- **Bot countries only, the same advice for every player** (2026-12-27, #274).
  Why: nothing measured says how strong a person is, as defender or attacker.
  Alternative: the play style card, which needs eight games and is a guess.
- **The defender's character is ignored** (2026-12-27, #274).
  Why: #269 (pull request #273) found no character that stands out beyond the margin.
- **A neighbour that opens counts 2 if easy, 1 if medium, 0 if hard** (2026-12-27, #274).
  Why: `startDifficulty` weighs 0, 1, 3 the other way round as costs; an easy neighbour is worth about twice a medium one that mostly ends in a draw.
  Alternative: count neighbours only.

## The world screen

Issue #155, part of #151. How it works is in [architecture/world.md](architecture/world.md), The world screen.

- **The screen opens on your countries and the countries you can attack, and "Naar jouw landen" goes back there** (2026-12-09, #155).
  Why: that is where the next move is; only your own countries would show Luxembourg at the highest zoom with none of its neighbours.
  Alternatives: your countries alone; the whole map.
- **A tap on a country's sea counts for the country, and the click that ends a drag counts for nothing** (2026-12-09, #155).
  Why: Malta's sea is far bigger than its land, and a pan that ends over a country must not choose it.
  Alternative: only the land taps.
- **A country chosen with the keyboard puts the focus on the button of its card** (2026-12-09, #155).
  Why: the card is after the map in the page, so Enter on a country would otherwise leave the tab key to go through every other country first.
  Alternative: leaving the focus on the country.
- **Escape closes Lijst, then the card, then the screen** (2026-12-09, #155).
  Alternative: closing the screen at once.
- **The names of the 47 countries, and the short labels of the three whose name is long, are texts of the dictionaries in all four languages** (2026-12-09, #155).
  They sit in `src/i18n/countries.ts`; the Frisian and Romanian are a first version by the Builder, to be read by somebody who speaks them.
  Why: the short labels are a choice, and a Frisian speaker can only read what is written down.
  Alternative: the names of the browser's `Intl.DisplayNames`.

Issue #213, the start difficulty. The rule is in [architecture/world.md](architecture/world.md), The start difficulty.

- **Choosing a start shows how hard a start the country is, not its bot's strength and character** (2026-12-13, #213).
  Why: you play your own country yourself.
  Alternative: both, which mixes two meanings of "easy" on one card.
- **Three start difficulties** (2026-12-13, #213).
  Why: the measure rests on the neighbours' strengths, which have three levels, and nothing is tested in play.
  Alternative: five.
- **The start difficulty is the cheapest first four countries, easy 0, medium 1 and hard 3, cut at 0 and 3** (2026-12-13, #213).
  Why: it looks past the direct neighbours, and spreads Europe well (17 easy, 18 medium, 12 hard).
  Alternatives: the direct neighbours only; five countries (Europe 9 / 26 / 12, Asia 2 / 16 / 30).
- **One rule for both maps** (2026-12-13, #213).
  Why: a "hard start" means the same everywhere, so Asia has few easy starts (5, 21, 22).
  Alternative: even thirds per map.
- **Its own words ("Makkelijke start") and one line about the neighbours** (2026-12-13, #213).
  Why: nobody reads it as the bot's strength, and the line gives a reason you can see on the map.
  Alternative: the words alone.
- **The choose map is coloured by start difficulty** (2026-12-13, #213).
  Why: colours, key, card and Lijst say one thing.
  Alternative: keeping the bot strengths as colours, which shows the weak neighbours but contradicts the card.

## Playing a world

Issue #156, part of #151. How it works is in [architecture/world.md](architecture/world.md), Playing a world.

- **A battle is a state of the page `/wereld/<id>`, not an address of its own** (2026-12-09, #156).
  Back, ✕ and closing the app leave the world as it was: nothing is handed in until the game is over, and an attack that was never handed in changes nothing (#153).
  Why: a battle has nothing to come back to, since its game lives only in the page; an address would offer a game that cannot be continued.
  Alternative: `/wereld/<id>/aanval/<country>`, with the moves kept on the server as they are played.
- **The moves of a finished game are kept in the page until the world has answered** (2026-12-09, #156).
  A lost connection says the game couldn't be saved and offers "Probeer opnieuw"; nothing is shown as won or lost before the answer.
  Closing the page meanwhile loses them, which changes nothing in the world.
  Why: the server is authoritative, so only its answer says who won; a game needs no storage in the browser for the rare case that the connection fails and the page is closed.
  Alternative: keeping the moves in localStorage and handing them in at the next visit.
- **A draw offers "Nog een keer", a new attack on the same country** (2026-12-09, #156).
  Why: a draw changes nothing, and the attacker makes the first move again; asking the world again keeps one attack going per attacker.
  Alternative: playing the same game again without asking the world.
- **A world that has ended opens on how it ended, with "Bekijk de kaart"** (2026-12-09, #156).
  Why: the end is what the world's address has to say; the map is for looking at, with no attack possible.
  Alternative: opening the map with a banner.
- **"Je wereld" offers only the world this browser played last, and only while it goes** (2026-12-09, #156).
  A world that is over, somebody else's, or gone is not offered and a gone one is forgotten; Spellen lists all of them (#157).
  Why: one card keeps "Tegen een bot" short; what is not offered is still at its address.
  Alternative: a card for every world that is going.
- **The field of a world offers only fields of more than 36 cells, also for a field of your own** (2026-12-09, #156).
  A width or height that would make a smaller one can't be picked.
  Why: the server refuses a smaller field (`bad-world`), so the screen never offers it.
  Alternative: refusing it only when the world is started.
- **After a won battle the result lists every country you border now, easiest first** (2026-12-09, #156).
  Why: that is what to attack next; a long list is still short beside the map.
  Alternative: the three easiest, with "en N andere".
- **The archive keeps a summary per world, and Spellen lists the worlds from it** (2026-12-09, #157).
  The summary also holds who holds each country, for the small map of a card, and the archive knows which player a browser is in a world.
  Why: one call lists every world of a browser without waking each world; the owners are 47 short entries.
  Alternative: asking every world for its state when Spellen opens.
- **A world made before the summaries is listed from its next change on** (2026-12-09, #157).
  Why: the archive can't know a world it was never told about, and the worlds don't know each other; any battle or attack that changes the world tells it.
  Alternative: a one-time run over all worlds.
- **A card of a world is one link; "Verder spelen" and "Bekijk" only look like buttons** (2026-12-09, #157).
  Why: one thing to press, named by all the card's words, and no button inside a link.
  Alternative: a card with a separate button.
- **Assumed, until Vincent says otherwise** (2026-12-09, #157): a world that ended shows the day it ended and no lives; in the playful look the cards of the worlds stay in one column on a wide screen, since the page is one card there.

## A shape for every country

Issue #262. How it works is in [architecture/world.md](architecture/world.md), Rules and A battle, and [architecture/server.md](architecture/server.md), A room for a world.
Decided with Vincent on 2026-12-27.

- **Every country has a primary and a secondary shape, from a hand-made table by country code** (2026-12-27, #262).
  Why: it is the way the characters are done, the family can correct a pair, and a derived choice has no meaning.
  Alternative: a rule from the code or the neighbours.
- **All 36 shapes may be used, each as primary at most four times** (2026-12-27, #262).
  Why: their colours already pass the palette test; more than 93 countries on 36 shapes can't be unique, so the spread is bounded instead.
- **The bot plays the primary shape unless the attacker has it, and then the secondary** (2026-12-27, #262).
  Why: only the attacker holds a shape in a battle against a bot, so two shapes always suffice.
- **A taken country plays with the holder's shapes** (2026-12-27, #262).
  Why: it already plays as the holder, with its level and character.
- **Existing attacks and games keep their shapes** (2026-12-27, #262).
  Why: an attack stores its shapes, and a replay must look as it was played.
- **The card shows the two shapes; the map and Lijst show none** (2026-12-27, #262).
  Why: the map keeps its level colours, which say what you can win; the shapes are for the moment you choose to attack.

## Milestones

- **0 · Foundation:** project, CI, deploy.
- **1 · Playable 3×3:** the engine with tests, board and shapes, two players locally on one screen (to prove the engine and the UI).
- **2 · Online:** room server, create and join a room with a code, live moves, reconnecting.
- **3 · Big field:** configurable size and winning length, three or more players, choosing a shape, a field that grows with the game.
- **4 · History:** finished games are saved and can be watched again move by move, from a list of played games or a link. The engine already keeps the moves (milestone 1), so this builds on that.
- **5 · Polish:** the game in more languages (see Languages), animations, and the rest of what makes it nicer to play.
- **6 · Huis:** a house where the family meets: who is there, inviting players to a game, the games of the house and watching as a guest (see House).
- **7 · Wereld:** world mode: choose a country on the map of Europe and conquer its neighbours one game at a time, alone or together (see World).
- **8 · Azië:** world mode on a second map, Asia with 48 countries, next to Europe (see World, Asia, a second map).
- **12 · Eurazië:** world mode on a third map, Eurasia with the 93 countries of both (see World, Eurasia, a third map).

## Open questions

- The rules of the big field (how it grows, how many in a row) and more than twelve players: for milestone 3, not needed yet. (There are thirty-six shapes now, so the shapes are not what limits a game to twelve players.)
