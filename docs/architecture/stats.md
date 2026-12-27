# Statistics

Read this before changing `shared/stats.ts`, the stats routes or the page Statistieken.
The decisions are in [docs/plan.md](../plan.md), Decisions, "Statistics (#48)".

## Server

- `GET /api/stats` answers the statistics of all finished games together (`Stats` in `shared/protocol.ts`).
- They are worked out from `ArchiveStore.all()` by `computeStats` (`shared/stats.ts`, pure) every time, never kept as counters.
- A kind of game is a field with its outline, a row and a number of players; the heat maps stay `width` × `height` numbers, with 0 for a cell that doesn't exist.
- A heat map draws only the cells that exist, and an outline is named, not measured (`StatsPage.test.tsx`).
- A draw can end after as few as six moves on 3×3 (it ends when nobody can win any more), so the shortest and average game count it like any other.
- The answer holds only counts and shapes: never a name, a token or the moves of one game.
- A game with bots counts in every total: games, won and drawn, weeks, weekdays, hours, durations, moves, the starter and the kinds of game.
- Everything that names a shape counts only people: a bot's shape, wins and runs are left out of the shapes, the pairs, the fastest win and the longest run (`stats.test.ts`, "statistics of games with bots").
- A person who loses to a bot has lost: their run of wins stops.
- The browser may cache it for 30 seconds.
- `GET /api/stats/mine` counts the games of one browser (`OwnStats`, from `ArchiveStore.ownGames` and `computeOwnStats`); token and caching as in [server.md](server.md).
- Days, weeks and hours are Dutch time (`Europe/Amsterdam`).
- Anything about duration leaves out games without a `startedAt`.
- The rooms made and the rounds of each come from the `rooms` table and the `room_id` of a game.
- A room gets its id when it is made (`room-id` in its storage) and hands it over with every game, never inside the stored game.
- Rooms and games from before the ids have none and are not counted as rooms.
- The time of every move is not kept.

## The page (`src/stats/`)

- `StatsPage` (`/statistieken`) asks `GET /api/stats` through `stats/api.ts` and shows cards: totals and weeks, how long games take, the shapes, whether starting wins, each kind of game with two heat maps (first moves, winning cells), when people play, the rooms and rematches, and a few fun ones.
- With fewer than three games (`MIN_GAMES`) it says "Nog te weinig spellen" instead of averages.
- The look paint is at the bottom of `Stats.css`, so a look file needn't change.
- The charts (`Charts.tsx`) are CSS bars and SVG heat maps with no chart library.
- Every chart says its numbers in text: a bar is a list item for screen readers, and a heat map names its busiest cells in words. Never only in colour.
- `stats/OwnStats.tsx` shows the browser's own numbers on the page of played games; it shows nothing while fetching, on a failure or without games.

## Play style (#257)

- `stats/PlayStyleCard.tsx` shows "Zo speel jij" at the top of Statistieken, above the totals; it reads the games of the device itself, never the server, so it is there while the numbers load and when they fail (see [computer.md](computer.md), Reading a player).
- With fewer than three kept games the card stays and says how many are still needed ("Nog 2 spellen nodig"), how far the device is and which games count (no eraser or bomb, no squires, enough own moves, "Wie ben jij?" on one screen); it is read out as sentences.
- With three or more its button starts "Tegen een bot" with a bot of that level and character (`wantBot`, kept in memory only).
- The card is not on the page of played games (`/spellen`).
- The settings page has a card "Bewaarde spellen" with the number of kept games, a link "Bekijk hoe je speelt" to Statistieken and "Wis mijn speelstijl" (`clearRecordedGames`), after which the card on Statistieken is the empty one again.
- `StatsPage.test.tsx` and `GamesPage.test.tsx` check where the card shows, and `playStyleRecord.test.ts` that nothing of the record is sent.
