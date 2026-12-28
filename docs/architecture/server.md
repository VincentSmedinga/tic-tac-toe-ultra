# Room server and archive

Read this before changing `server/`, `shared/protocol.ts`, `shared/world-protocol.ts` or how games are stored.
The decisions and their reasons are in [docs/plan.md](../plan.md), Decisions (rooms, archive, who may see a game).

## Rooms

- A room is a Durable Object (`server/room.ts`, SQLite storage, WebSocket Hibernation API).
- It only connects Cloudflare to code that can be tested without it.
- `room-logic.ts` holds the rules as functions on a `RoomState` of `{ round, seats, moves }`: the field and number of seats, who sits where, who may start, choosing a shape, whose move, rematch.
- A seat is a person, `{ token, id, name?, shape?, left? }`, or a bot, `{ id, ai, shape }` with no token; the seats are kept in seat order, and a seat that isn't in the list is free.
- The ids are `X`, `O`, `3`, `4`, …; a person takes the first one that is free, a bot the one the maker asked for (`seatId`, `seatIndex` in `shared/room.ts`).
- The game is never stored in the room: it is rebuilt from the moves with the engine, with `roomConfig(round, shapes)`.
- `upgradeRoom` reads a room stored before shapes could be chosen.
- `room-session.ts` decides what happens when a socket says something or goes away, through a `Host` interface that the Durable Object implements and the tests fake.
- `room-expiry.ts` is the rule for when a room is deleted (`mayGo`), tested without the Durable Object.
- The server is authoritative: it validates every move with the engine and sends the new state to everyone.
- The Node tests use a stub for `cloudflare:workers` (`server/testing/`).
- The real Durable Object is tested end to end with two browsers (`e2e/online.spec.ts`).

## Routes (`server/index.ts`)

- `POST /api/rooms`: make a room; the body may carry the field and the number of seats.
- More seats than the field takes (`maxPlayers`) is `bad-field`, as a field that is no field (`index.test.ts`).
- A field that is not a rectangle carries its `outline` and is accepted only as `OUTLINE_FIELDS` has it, see [game-engine.md](game-engine.md).
- `GET /api/rooms/:code`: whether the room exists.
- `GET /api/rooms/:code/ws`: the WebSocket.
- `POST /api/houses`, `GET /api/houses/:code` and `GET /api/houses/:code/ws`: the same for a house, see [house.md](house.md).
- `GET /api/houses/:code/games`: the played games of a house, as `GameSummary`s (`houseGamesSchema`), newest first, at most 20 (`HOUSE_GAMES`), `no-store`; 404 for a house that doesn't exist (`index.test.ts`).
- A house makes a room itself, through the room's `createForHouse` (no route): every seat taken, with its name and shape, so the game is on at once and `join` from anybody else makes them a guest, see Guests below.
- A room made by a house keeps its code (`house` in `RoomState`, sent in the state) and tells it about its rounds through `Host.report`; a room without a house or a world tells nothing (`room-session.test.ts`).
- `RoomReport` is `over` with the winner and the game's id, `started` with the players of a rematch, `guests` with who watches, `seated` with a guest who got a seat, `kept` when the archive has a round, and `world` with the id of the world a lobby made.
- A house's room can have bots (#139): `createForHouse` takes seats that are a person or a bot (`HouseRoomSeat`), the bots after the people, and `newHouseRoom` gives them their seats like `add-bot` does, so the room plays them as in Bots in a room below; nobody can add, change or remove them after (`room-logic.test.ts`).
- A house makes the lobby of a world with `createForHouse(…, world)`, for people it invited to a world; the room tells the house the world's id when it has made it (`RoomReport` `world`), see [house.md](house.md).
- A lobby of a world has no guests: `join` from anybody without a seat answers `room-full`.
- A world makes a room the same way, through `createForWorld`, for a battle between two of its players, see Worlds, Together.
- `GET /api/games/:id`: a `StoredGame` for anyone who has the id.
- `GET /api/games`: the games of one browser, as `GameSummary`s, newest first, a page at a time.
- `GET /api/stats` and `GET /api/stats/mine`: see [stats.md](stats.md).
- `/api/worlds`: see Worlds below.
- The Worker also answers the pages of the app, see [pwa.md](pwa.md).
- The server stays language-free: errors and close reasons are codes, and the app has the words (`problem.*`).

## Messages (`shared/protocol.ts`)

- Every message is validated with the schemas in `shared/protocol.ts`.
- The limits of a field are checked on what is asked for (`fieldSchema`, `roomSettingsSchema`), not on what the app reads: a `state` of a room or a house is taken with any field a game could be played on (`toldFieldSchema`, `protocol.test.ts` and `house-protocol.test.ts`), so an app left open can read a room made after the limits changed.
- A client says `join` (optionally with the shape it had last time), `choose` (a shape, until the game starts), `start` (only the first seat, to begin with fewer people than seats), `move` or `rematch`.
- The first seat may also say `add-bot`, `change-bot` and `remove-bot` with a seat, before the game, see Bots in a room.
- A client may also say `leave`, once the round is over, see Leaving below.
- A server message is a full `state` snapshot or an `error` (only to the sender).
- The `state` says who sits where with which shape and how many `seats` the room has; a bot's seat has `ai` and is always `connected`.
- Once every seat has a shape, the `state` also carries the config plus the moves, which the receiver replays.
- `gameId` in the `state` says where the game of a finished round is kept, and only once the archive has it.

## Tools

- A room can be made with `tools: true` (`POST /api/rooms`, or by a house): its rounds are played with the eraser and the bomb (docs/plan.md, Bom en gum).
- `allowsTools` in `shared/room.ts` says which fields take them (more than 36 cells); a smaller field, or a room for a world, is `bad-field` (`index.test.ts`).
- The room keeps the setting through sleep and rematch, the `state` has `tools` from the start, and the config of a game in it, stored or not, has `tools: true`.
- A `move` may carry `kind` (`erase` or `bomb`); the engine decides whether it is allowed, and works out what each player still has from the moves.
- A bot plays whatever move the engine chooses, a tool move included (`room-tools.test.ts`).
- A `join` says `tools: true` when the app can play with tools; without it a room with tools refuses, also a seat or guest it already knows, since that app would read a tool move as a mark.
- The refusal is `invalid-message` followed by `app-too-old`: an app from before tools knows only the first, on which it says something went wrong and stops trying (`room-session.test.ts`).

## Leaving

- `leave` is accepted only when the round is over (or the room is damaged); during a round, before the game has started, and while choosing it answers `game-not-over`.
- A seat that leaves gets `left`: the number of the round it was in. The seat stays (its id, token and shape), so the ids of the other seats don't move and nobody else can sit in it.
- A seat counts in every round up to and including the one it left in (`playingSeats` in `room-logic.ts`) and in none after it. The round that was just played keeps all its players; the next one is played by the seats that are left.
- `finishedGame` takes its `players` and `owners` from `playingSeats`, so both skip the seats that left.
- `stateFor` still lists a seat that left, with `left: true`, so the others can say who left; the one who left gets no more state.
- `join` with the token of a seat that left answers `left` (final). `move`, `choose`, `start`, `rematch` and a second `leave` from such a token answer `not-joined`.
- `rematch` with fewer than two seats left answers `room-over`.
- The session closes the sockets of the one who left with `CLOSE_LEFT` (4410), after the others have been told; the app goes to the start on that code.
- When nobody is left, the session calls `Host.remove()`: the Durable Object records it and sets its alarm for now, and the alarm deletes the room as soon as no game waits for the archive and no socket is open (`mayGo` in `room-expiry.ts`).
- Leaving never touches the archive: the game was kept when the round ended and stays in the games of everybody who played it.
- Tests: `room-logic.test.ts` (leaving after a round), `room-session.test.ts` (leaving the evening), `room-expiry.test.ts` and `e2e/online.spec.ts`.

## Guests

- Only a room made by a house has guests: `join` with a token that has no seat there adds a guest (`Guest` in `room-logic.ts`) instead of answering `room-full`.
- Before that, the Durable Object asks the house whether it knows the browser (`newToHouseRoom`, `House.knows`); a stranger, or a house that is gone or doesn't answer, gets `room-full` and its socket is closed with 4409 (`e2e/house-guests.spec.ts`).
- A guest needs a name (without one: `room-full`) and gets an id of its own (`g1`, `g2`, …, `guestId`), never a seat's.
- A guest keeps the shape it brings only while no seat or other guest has it.
- A room holds at most 36 guests (`MAX_GUESTS`, the size of a house); one more is `room-full`.
- A guest is in the `state` of everybody (`guests`: id, name, shape, `invited` while an invitation runs) and is `you` in its own; its `move`, `choose`, `start` and `rematch` answer `not-joined`.
- A guest may `leave` at any time, also during a round: it is taken out and its socket closed with `CLOSE_LEFT`.
- A guest whose last socket closes is gone (`withoutGoneGuests`); nothing is kept for it.
- The first seat may say `invite-guest` with a guest's id: refused with `no-guest`, `shape-needed`, `shape-taken`, or `room-full` once the room has as many seats as the field takes (`maxPlayers`, a seat that was left counts).
- The guest answers with `answer` within a minute (`INVITATION_MS`), or `no-invitation`; the room's alarm also wakes for the invitation that lapses first (`invitationUntil`).
- A yes adds a seat after the last one with `from`, the next round: `playingSeats` leaves it out of the round being played, so its `move` answers `not-your-turn` until then and it isn't in that `finishedGame`.
- A yes that takes the last seat ends the other guests' invitations (`room-session.test.ts`).
- Guests are never in `finishedGame` or the archive (`room-session.test.ts`).

## Bots in a room

- The one who made the room (the first seat) puts a bot on a free seat with `add-bot`, before the game: the level and character of the last bot in seat order (`medium` and `balanced` for the first) and the first free shape in the order of `SHAPE_IDS` (`addBot` in `room-logic.ts`).
- Anybody else gets `not-host`; a seat somebody has just taken `seat-taken`, which the app shows as an alert, also when that filled the room; once the game is on `game-started`; a fifth bot `too-many-bots` (`MAX_BOTS`).
- While the maker is the only person, a bot may not take the last seat a second person needs (`not-enough-players`): a room plays with at least two people.
- `change-bot` changes the level, character or shape (`shape-taken` when somebody else has it); `remove-bot` frees the seat.
- Both are accepted until the game itself has started, so also while somebody in a full room still chooses a shape (`room-logic.test.ts`).
- A person who chooses a bot's shape gets it, and the bot takes the first free shape; joining with a shape a bot has doesn't take it.
- Starting (`start`, or every seat a bot or a person who has chosen) needs two people; "Start met {count} spelers" counts the bots.
- A rematch needs two people present (`presentCount` leaves bots out), and `stateFor` and the app never show a bot as away.
- When it is a bot's turn the session sets `botAt` in the room: now plus `botPause` (the first bot after a person 0.6 to 1.3 seconds, a bot after a bot 0.5 to 0.7). A change that doesn't change whose turn it is keeps it.
- The room's one alarm is set to the earliest of `botAt`, the archive's retry and the room's expiry; when it goes off, `RoomSession.wake` plays the move through `play`'s rule (`playBot`), with `Math.random` from the server. A room that slept plays it when it wakes.
- A bot on a field of nine cells or fewer plays `balanced` (`playedAs`), and is stored so.
- A finished game holds each bot as a player with `ai` and no owner.
- Tests: `room-logic.test.ts` (bots in a room) and `room-session.test.ts` (with a fake clock: the pause, two bots in a row, a room that wakes up); end to end `e2e/room-bots.spec.ts`.

## Tokens and privacy

- A token identifies a browser. It never leaves the server and is never in a stored game.
- Tokens are stored only as hashes (SHA-256) in the archive's table of who sat at what.
- A token travels in the `X-Player-Token` header, never in an address. Answers that depend on it are `private, no-store`.
- A game holds the moves and the typed names, never a token.

## The archive

- `server/archive.ts` is a second Durable Object class that holds every finished game; `archive-store.ts` is its SQL.
- `archive-store.test.ts` runs on `node:sqlite`, which is why `tsconfig.node.json` types that one test.
- When the move that wins or draws a round is played, the session gives the game an id (`game-id.ts`) and hands it to the `Host`.
- The game waits in a queue in the room's storage (`archive-queue.ts`, tested with a fake host) until the archive confirms it; the room's alarm tries again when that fails.
- A game that isn't finished is not kept. Stored games are never deleted.
- The room notes when the first move of a round was played (`startedAt`, from `Host.now()`); a `StoredGame` carries it next to `finishedAt`.
- `GET /api/games` finds the games through the hashed token; a page continues after the last game of the one before (`next`), so new games don't make it skip or repeat one.
- Which player a browser was in a game comes from `player_id` in the `players` table.
- A room hands every owner over with the player it was (`{ token, player }`), and `save` links them by that id, not by position (`archive-store.test.ts`).
- A plain token in `owners` is how a room queued a game before bots: `save` still takes it as the player at its position, when there are as many owners as players.
- A bot is a stored player with `ai: { level, character }` (`storedPlayerSchema`) and no name; games from before have none and read as before.
- A bot has no owner and no token, so nothing about it is in the `players` table; an owner handed over as a bot's player gets no `player_id`.
- A battle of a world is stored with its `world_id` next to it (`archive-store.ts`), as a room's `room_id` is, never inside the stored game.
- A round of a room made by a house is stored with the house's id (`house_id`, the house's `archive-id`, not its code, which is used again), and `houseList` gives the newest 20 of one house (`archive-store.test.ts`).
- `GET /api/games` leaves the battles of a world out: they are shown in their world; the statistics count them like every game with bots (`archive-store.test.ts`).
- The bot of a world's battle is a stored player with `ai` and its `country` (the code); games from before have none and read as before.
- The helper of a side in a team battle is `helper: { country, ai }` on that side's stored player, and the stored `config` names the sides that had one (`helpers`); a game kept before has neither, and a team battle counts in the statistics and stays out of `GET /api/games` like any battle with bots (`archive-store.test.ts`).
- `GET /api/games/:id` says the `worldId` of a battle, read from the `world_id` column, so the page of the game can link to its world.
- The archive also holds a summary per world (`worlds`: the newest `WorldSummary` and when it changed) and who plays in it (`world_players`: the hashed token, the world and the player's id).
- A world hands its summary over when it is made and whenever the summary changed; it waits in the world's storage (`SummaryQueue` in `archive-queue.ts`, only the newest one) until the archive confirms it, and the world's alarm tries again.
- `saveWorld` ignores a summary older than the one it has, so a late retry never puts a world back (`archive-store.test.ts`).
- A world made before the archive kept summaries is listed from its next change on; nothing fills them in.

## Worlds

- A world is a Durable Object of its own (`server/world.ts`, SQLite storage), bound as `WORLD` in `cloudflare.config.ts`; the rules of a world are in [world.md](world.md).
- It only connects Cloudflare to `world-session.ts`, which is tested with a fake host (`world-session.test.ts`), on the maps of `shared/world/maps.ts` or on one small map that every world of the session is played on.
- A world names its map (`map`: `europe`, `asia` or `eurasia`, `worldMapIdSchema`), keeps it in its storage and plays every rule on it: the countries players begin in, attacks, neighbours, levels, characters and the end (`world-session.test.ts`).
- A world stored before worlds named their map has none and is Europe, and so is a request without one; nothing is migrated.
- A world's id is random, 16 URL-safe characters like a game's (`newGameId`), so `/wereld/<id>` can't be guessed; knowing it lets you look.
- It keeps the state of the rules (`World` in `shared/world/rules.ts`), the SHA-256 of each player's token and the attacks going on; a world is never deleted.
- The squires the players named are in the rules' `World` (`squires`); a world stored before has none and reads with none, and nothing is migrated (`world-session.test.ts`).
- The player of a world played alone has the id `1`; the players of a shared world are `1`, `2`, … in the order the room gave them.
- The messages are zod schemas in `shared/world-protocol.ts`; every refusal is a code, and the app has the words.
- The map is sent wherever a world is: `GET /api/worlds/:id`, a battle's answer and the socket's `state` (`worldViewSchema`), and the summary in the archive and `GET /api/worlds` (`worldSummarySchema`); a summary kept before worlds named their map reads as `europe`, so the old rows of the archive still parse (`archive-store.test.ts`).

### Routes

- `POST /api/worlds` with a token and `{ map?, field, country, shape }`: makes a world for one player on the map (Europe without one) and answers `{ id }`.
- The body may say `easier: true` (#280): an easier world, where hard countries play as medium (`playedLevel`, [world.md](world.md), Rules); it is kept on the world and sent in its view (`worldViewSchema`); without it, and for every world stored before it, nothing changes (`world-session.test.ts`).
- A field of 36 cells or fewer, a field the engine doesn't play, an unknown map, a country not on the map or an unknown shape is `bad-world`; no token is `no-token`.
- `GET /api/worlds` with a token: the worlds this browser plays in (`worldListSchema`), from the archive, the one changed last first, at most 100 (`MAX_WORLDS`); `private, no-store`, and `no-token` (401) without a token.
- A listed world is its summary (`worldSummarySchema`: the map, the field, the players with their lives and number of countries, who holds each country, `going`, `won` or `over`, and when it began and ended), with which player you are (`you`) and when it changed; never a token.
- `GET /api/worlds/:id/ws`: the WebSocket of the world, see Together; from this site only, as a room's.
- `GET /api/worlds/:id`: the world (`worldViewSchema`) for anyone with the id, never a token; with a token it also says which player you are (`you`) and is then `private, no-store`.
- The view says the names given (`squires`, empty without) and, for a battle and a fight, who helped (`helpers`); a bot country's squires are never sent: they are the countries it holds that aren't its own (`squireOf`).
- An unknown id, or something that is no id, is `no-world` (404).
- `POST /api/worlds/:id/squires` with a token and `{ country }`: names a country of the player a squire of their own country, as `nameSquire` allows, and answers the world as it is now (`worldViewSchema`, `private, no-store`); a shared world sends every socket its new `state`.
- Its refusals are the rules' code (`world-over`, `out`, `not-yours`, `start`, `already`, 409), `not-player` (403), `no-token` (401) or `bad-request` (400); there is no route to take a name back.
- `POST /api/worlds/:id/attacks` with a token and `{ country, helper? }`: checks the attack with the rules and answers its id, the country, the bot country that defends it with its level and character, the shapes of the battle and the helpers (`attackSchema`); on a country of a player who is there it answers `{ challenge }` instead (`attackAnswerSchema`), see Together.
- `helper` is the code of one of the player's squires, `null` for alone, or left out: an app from before squires, which gets a battle with no helper on either side, also against a bot country that has squires (`world-session.test.ts`).
- With `helper: null` or a squire, the defender's helper comes with the rules' `helpersOf`; any other `helper`, or one against a player's country, is `helper`.
- `helpers` in the answer is per side `null` or `{ country, level, character }` as `helperBot` gives it, and is left out when nobody helps; a helper has no shape, it plays its side's.
- The attack is kept with its helpers, and so is the fight in the world, so the hand-in uses the same ones even when the world changes meanwhile: a squire taken by somebody else still helps this battle to its end.
- The attacker plays their own shape and moves first; the bot plays its country's primary shape from `COUNTRY_SHAPES` (`shared/world/shapes.ts`), and its secondary shape when the attacker has the primary one (`botShapeFor`), for an attack on a bot country and for the bot that stands in for a player who is away.
- A country a bot country took plays with the shapes of the bot country that holds it (`attack.defender.country`); a squire plays its side's shape, never one of its own country's.
- An attack stores its `shapes`, so attacks and games from before keep theirs; nothing is migrated.
- `WorldSession` takes the shape table as its third argument, so a test with a small map of made-up codes brings its own (`world-session.test.ts`).
- A refusal is the rules' code (`world-over`, `out`, `own`, `not-neighbour`, `busy`, `locked`, and `helper` for a helper that isn't the attacker's squire, 409), or `not-player` (403) for a token that isn't in the world.
- A new attack by the same player replaces one of theirs against a bot that was never handed in; handing that one in is `no-battle` and changes nothing.
- An attacker whose challenge waits or whose battle against a player is on can't attack (`busy`): a battle with a player is never dropped.
- `POST /api/worlds/:id/attacks/:attack` with a token and `{ moves }`: the world builds the config itself (its field, the attacker's shape first) and replays the moves with the engine's `applyMove`.
- It accepts only a finished game of legal moves that ends on its last move; anything else is `bad-game` (400) and changes nothing.
- The config has `helpers` for each side the attack gave a helper, so the engine refuses a move with the wrong `helper` flag, or a flag on a side without a helper, as any illegal move; the server checks no further who made a helper's marks, as it cannot know a bot made the bot's.
- Then it applies the result with `finishBattle`, gives the game an id, queues it for the archive and answers the world as it is now with the game's id (`battleAnswerSchema`).
- An attack that was replaced, handed in already, or ended with the world is `no-battle` (409).

### Battles in the archive

- A world hands its battles to the archive through its own `ArchiveQueue`, kept in its storage, and its alarm tries again after 30 seconds when that fails.
- The answer to a battle waits for one try, so the game can mostly be watched again at once.
- A world keeps no token, so it hands the archive the hash, and the archive keeps it as it is (`Archive.saveHashed`).
- A battle's `startedAt` is when its attack began.
- A team battle is kept with the helpers of its attack: `config.helpers` and the `helper` of each side's stored player.

### Together

- A shared world is made by a room (#159) with `World.createTogether` (no route), on the map it is given (`sharedWorldSchema`, Europe without one): two to `worldPlayersMax(map)` players (sixteen on Eurasia, eight on the other maps), each with a token, a name, a shape and a country of their own; anything else is `bad-world` (`world-together.test.ts`).
- A room's world lobby makes its world on the room's map (#182), see A room for a world; `sharedWorldSchema` takes `easier` too (#280), and the world is easier when it is true (`world-together.test.ts`).
- The challenge and the battle against a bot stand-in use the level played in that world (`playedLevel`).
- `world-session.ts` gets the sockets through `WorldHost` (`sockets`, `attach`, `send`, `close`), as a room's session does; the Durable Object keeps on each socket only whether it joined and which player it is.
- A socket says `join` with the token first: with a player's token it makes that player there, with any other token it only looks and is never counted.
- A player is there while one of their sockets is open; the countries of a player who isn't are `locked`, which the session passes to the rules as `present`.
- A duel between two players has no helpers, and neither has the bot that stands in for a player who does not answer: an attack on a player's country with a helper is `helper`, and the stand-in plays alone (`world-together.test.ts`).
- The world sends every socket that joined a full `state` on every change (`worldStateSchema`): the world, who is there (`there`), the challenges waiting, and for a player their own attack against a bot (`attack`) and the code of the room of their battle with a player (`room`).
- That `attack` is the one `POST .../attacks` answered, `helpers` included: the page may play the battle from either, so it is never copied field by field (`world-together.test.ts`).
- An attack on a country of a player who is there keeps it `busy` and sends that player a challenge with `until`, a minute from now (`ANSWER_MS`).
- The defender says `defend` with the challenge's id before `until`: the world marks it answered, makes a room for the two (`WorldHost.makeRoom`, the attacker first) and sends both its code; anything else is `no-challenge`, `not-joined` or `not-player`.
- No answer by `until` (the world's alarm), the defender's last socket closing, or a room that can't be made turn the challenge into a battle against a bot at the country's own level and character, played in the attacker's browser and handed in as any attack; its result counts as if the defender had played.
- While such a battle is on the defender stays `busy`; it lapses, changing nothing, once its attacker has had no socket to the world for ten minutes (`STAND_IN_AWAY_MS`, so that a locked screen doesn't cost the battle), so that nobody is kept busy for ever.
- The minute away that loses a battle in a room (`AWAY_MS`) and the minute to answer a challenge are not changed by it; `world-together.test.ts` has the ten minutes.
- So the app keeps the world's socket open while the attacker plays that battle; after ten minutes without it, handing it in answers `no-battle`.
- A battle in a room that the room never reports on (a failed call) lapses, changing nothing, a day after the room was made (`DUEL_MS`, as long as an untouched room lasts).
- An answered challenge still without a room a minute after its `until` (`MAKING_ROOM_MS`) becomes a battle against a bot.
- The world keeps when each player who isn't there went (`away`) and asks for its alarm at the earliest of these times (`nextWake`), next to the archive's retry.
- Every change drops the attacks, challenges and duels whose battle is no longer in `fights`, so the end of a world ends them all.

### A world's room

- `createForWorld` makes a room of two seats, the attacker first, on the world's field (`newWorldRoom`); the state says `world`, and a rematch is `room-over`: a new battle is a new attack.
- Its seats hold the SHA-256 of each token, as the world keeps them: the Durable Object hashes the token of a `join` before the session reads it, and hands the game to the archive with `saveHashed`, with the world's `world_id` and the room's `room_id` next to it.
- When the game ends the room reports `over` with the winner's shape and the game's id to the world (`World.roomReport`), and the world applies it with the rules: only the attacker can lose a life.
- A person with no open socket to the room is away (`away`, by seat, from when the room was made); away for a minute loses the battle, and when both are, the attacker does (`awayLoser`).
- A battle lost by being away ends at once (`lost`, sent in the state): no more moves, no game kept, and the report has no game id, so the world's battle has `gameId: null`.
- The room's alarm is the earliest of a bot's move, the first minute away that is up, the archive's retry and its expiry.
- Tests: `room-session.test.ts` (a room made by a world) and `world-together.test.ts`, both with a fake clock.

### A room for a world

- `POST /api/rooms` with `world: true` makes a room whose people play a world together (#159): the field must be one a world takes (`isWorldField`) and there are at most `worldPlayersMax(map)` seats, sixteen on Eurasia and eight on Europe and Asia (`roomSettingsSchema`); anything else is `400`.
- The seats of a world's room count neither the field nor `PLAYER_LIMITS.max` (twelve): a world's battles are two players, so `maxPlayers(field)` doesn't apply to it; an ordinary room keeps two to twelve and the field's rule (`protocol.test.ts`, `room-logic.test.ts`).
- `state.seats` may be up to sixteen, for such a room.
- The body may name the world's map (`map`: `europe`, `asia` or `eurasia`, #182, #267), Europe without one, so an app from before maps still makes the rooms it did; a map without `world` is `400` (`index.test.ts`).
- The body may say `easier: true` (#280) with `world` and never without it (`400`); the lobby keeps it (`lobby.easier`), the state tells it, and `sharedWorldOf` hands it to the world the room makes; a room without it is as before (`index.test.ts`, `room-logic.test.ts`).
- The room keeps the map in its lobby (`lobby.map`) and sends it in the state; a room stored before rooms named their map has none and is Europe, and so reads the app (`protocol.test.ts`, `room-logic.test.ts`).
- Such a room has a `lobby` and never a game: `isOn` is false however full it is, and a bot is refused (`invalid-message`).
- `choose-country` gives a seat the country it begins in, or another one: it must be on the room's map, or it is `invalid-message`, and nobody else's (`country-taken`), and not next to another seat's country over land or sea (`country-near`, `nearbyStart` of `shared/world/rules.ts`, #258); a seat can choose its own country again, and moving frees what its old one blocked; the state tells everybody `lobby.countries`, by seat.
- Two seats that pick neighbouring countries at once are decided in the order the room receives them: the second hears `country-near` and the first keeps its pick (`room-logic.test.ts`, `room-session.test.ts`).
- `start` is the first seat's, with at least two people who each have a shape (`shape-needed`) and a country (`country-needed`), and countries that are no neighbours (`country-near`), so that `createWorld` never refuses what a room made.
- From `start` the lobby is closed (`starting`): no newcomer, no other country (`game-started`) and no other shape (`shape-locked`), so the world is made from what everybody saw.
- The session then asks its host for the world (`makeWorld`): the Durable Object calls `World.createTogether` with the room's map, the field and, in seat order, each seat's token, name, shape and country, under a new id, and tries another id when that one is taken.
- The room tells every socket the world's id (`lobby.world`), also to somebody who comes back to the room later; a world that couldn't be made opens the lobby again and answers the first seat `world-failed`.
- A room is the only thing that knows its people's tokens, which is why the room makes the world and not the app.
- Tests: `room-logic.test.ts` and `room-session.test.ts` (a room for a world), `index.test.ts` (the route) and `e2e/world-together.spec.ts` with the real Durable Objects.
