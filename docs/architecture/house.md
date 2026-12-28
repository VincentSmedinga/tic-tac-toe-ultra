# The house

Read this before changing a house: its server, its messages or its screen.
The decisions are in [docs/plan.md](../plan.md), House; the guests of a room are in [server.md](server.md), Guests.

## Server

- A house is a Durable Object of its own (`server/house.ts`, SQLite storage, WebSocket Hibernation API), bound as `HOUSE` in `cloudflare.config.ts`.
- `house-logic.ts` holds the rules as pure functions (`join`, `choose`, `invite`, `remove`, `stateFor`), tested without Cloudflare (`house-logic.test.ts`).
- `house-session.ts` decides what happens on a message or a closed socket, through a `HouseHost` that the Durable Object implements and `house-session.test.ts` fakes.
- Who is on a socket (`Member`: token, name, shape, when they came in) lives in the socket's attachment; the storage holds the code, when it was last touched, and `HouseData`: the running invitations and the games it made (the newest 50, `GAMES_KEPT`).
- Who is in the house is the open sockets that have joined; a browser with two sockets is one person, and joining on a new socket closes the old one with `CLOSE_REPLACED`.
- A house is deleted a day after it was last touched while no socket is open (`mayGo` in `room-expiry.ts`); coming in and going away both touch it.
- The code is six digits (`newHouseCode` in `house-code.ts`, `houseCodeSchema`), so one field on the start screen tells it from a room's four consonants.
- A house holds at most one person per shape (`HOUSE_LIMIT`, 36); one more is refused with `house-full` and the socket is closed with 4409.
- The messages are in `shared/house-protocol.ts` (zod): a person says `join` (token, a required name, the shape of last time), `choose`, `invite`, `answer` or `remove`.
- The house answers with the whole `state` or an `error`, which only the sender hears.
- `join` sent again on the same socket changes the name and keeps the place in the list.
- A shape is unique in a house: `join` gives the shape asked for only when nobody else has it, `choose` answers `shape-taken`.
- The state lists the people in the order they came in, each with an id (the socket's), the typed name, `number` (2, 3, …) for a name somebody before them has (`nameNumbers` in `shared/house.ts`, capitals don't count), the shape and a status (`statusOf`: `free`, `inviting`, `invited`, `playing`, `watching`).
- After those who have the house open, the list holds the people of a running invitation and of a round being played in a room of the house, also when they have the house closed, with the id they had when they were invited.
- A shape is held by everybody in that list, so nobody takes the shape of someone who is playing with the house closed.

## Inviting

- `invite` names people by their ids and a field (`fieldSchema`, as a room); everybody in it, the one who invites too, must have the house open, be `free` and have a shape, or it answers `not-free` or `shape-needed`.
- At most eleven are invited to a game: the one who invites plays too, and a room holds twelve (`PLAYER_LIMITS`); a world on Eurasia has up to fifteen invited.
- With the one who invites, no more are invited than the field takes (`maxPlayers`): the message is refused otherwise (`house-protocol.test.ts`).
- Somebody invited isn't free until they answer no, so nobody is invited twice at once; `choose` answers `not-free` while someone is not free, since the room is played with the shape of the invitation.
- `answer` (yes or no) is for the open invitation of the sender, once; otherwise `no-invitation`.
- An invitation is over when everybody has answered or after a minute (`INVITATION_MS`); `settle` in `house-logic.ts` decides, the last answer and the house's alarm call it (`house-session.test.ts` moves the clock on).
- The alarm of a house is set for the first invitation that lapses, or else for a day after it was touched (`schedule` in `house.ts`).
- With two players or more (the one who invited first, then those who said yes) the house makes the room (`createForHouse` on a free room code) and keeps the game; with fewer it sends `invitation-off` to the one who invited and whoever said yes, and `no-room` when the room could not be made.
- The state of somebody in an invitation has `invitation` (who invited, the field, and each invited person's answer), and of somebody playing `room`, the code of their room.
- A room of the house reports `over` and `started` (`roomReport` on the Durable Object): who plays is `playing` until the round is over, and again after a rematch; a round the house hasn't heard of for a day counts as over.

## Games and guests

- A room also reports `guests` (who watches), `seated` (a guest who got a seat, and plays from then on) and `kept` (a round is in the archive); `reported` in `house-logic.ts` applies them.
- A guest of a room is `watching` in the house while that game runs, with the id it has in the house, or a new one (`HouseHost.newId`) for somebody who isn't in it (`house-session.test.ts`).
- A guest's shape is held in the house only when nobody else there has it.
- The state has `games`: the running games of the house, newest first, with the room, the field, the players' ids and the guests' ids.
- The state has `played`, the rounds the rooms of the house have stored; the app fetches `GET /api/houses/<code>/games` again when it grows.
- The house keeps the SHA-256 of the token of every browser that joins it, the newest 200 (`known` in its storage), and forgets one that is removed; a room of the house asks `House.knows` before it lets somebody watch (`house-session.test.ts`).
- The played games are in the archive under the house's own id (`archiveId` in `house.ts`, made the first time it is asked for and kept as `archive-id`), never under its code.
- The lobby of a world is not among the `games` and has no guests: there is no game in it to watch.
- The state has `worlds`: the worlds the house's people started (a game with `worldId`), newest first and at most ten (`WORLDS_SHOWN`), each with its id, its field and its players' names and shapes as the house knew them, with the `number` the house gives a name while that person is in its list (`house-session.test.ts`).
- The house doesn't know how a world goes: the app asks each world (`GET /api/worlds/:id`, without a token) when the list of ids changes (`HouseDeps.worlds`, `HousePage.test.tsx`).

## Tools in an invitation

- `invite` takes `tools: true` for one game with the eraser and the bomb: only on a field `allowsTools` takes, never with `world` (`house-protocol.test.ts`).
- The state's `invitation` says `tools` to everybody in it, and `createForHouse` makes the room with them, see [server.md](server.md), Tools (`house-session.test.ts`).

## Bots in an invitation

- `invite` takes `bots` (#139): one to four (`MAX_BOTS`), each with a level, a character and a shape of its own, counted with the people against the twelve of a room and the field (`house-protocol.test.ts`); never with `world`.
- The house refuses a bot whose shape somebody in the house has (`heldShapes`: who has it open, who it keeps and the bots of its games, running or between two rounds) with `shape-taken`; it doesn't hold the bots' shapes of an invitation.
- The invitation keeps the bots, and the state's `invitation` says how many (`bots`), to the one who invites and to the invited.
- When it starts, `seatsOf` makes the seats: the one who invited, those who said yes, then the bots in the order of the form; a bot whose shape somebody took meanwhile gets the first shape nobody has (`house-logic.test.ts`, `house-session.test.ts`).
- `createForHouse` takes those seats (`HouseRoomSeat`: a person, or a bot with `ai` and a shape); the room plays the bots as any room does (#138, `room-logic.test.ts`).
- The game of the house keeps the bots' shapes (`bots`), and the state's `games` has them after the players; bots never leave a room, so a rematch keeps them.
- Its bots' shapes are held for as long as the game is alive (`isAlive`: the house has heard from its room within a day), also between two rounds; a world holds none: `choose` answers `shape-taken`, `join` doesn't give one, and a guest doesn't bring one (`house-logic.test.ts`).
- The state's `games` lists only the games being played; the state's `between` lists the bots' shapes of the games between two rounds, one list per game, newest first, and is left out when there are none (`house-session.test.ts`).
- The shape picker and the bots of "Een spel beginnen" take both: a shape is shown as "<vorm>, van Bot 1" and no new bot gets it (`HousePage.test.tsx`, in Dutch, English and Frisian).

## Inviting to a world

- `invite` takes `world: true` for a world its people play together (#160, [world.md](world.md)) instead of one game: the field must be one a world is played on (`isWorldField`: more than 36 cells) and at most `worldPlayersMax(map)` play, the one who invites counted (sixteen on Eurasia, eight on Europe and Asia; the field's `maxPlayers` and the twelve of a room don't apply); both are checked by the schema (`house-protocol.test.ts`).
- Bots are never part of it: the countries are the bots; the schema refuses `bots` with `world` (`house-protocol.test.ts`, `house-session.test.ts`).
- The invitation keeps `world`, and the state's `invitation` says it, to the one who invites and to the invited.
- `invite` with `world` may name the world's map (`map`: `europe`, `asia` or `eurasia`, #182, #267), Europe without one; a map without `world` is refused by the schema (`house-protocol.test.ts`).
- `invite` with `world` may say `easier: true` (#280), an easier world, and never without `world` (`house-protocol.test.ts`); the invitation keeps it, the state tells it in `invitation.easier`, and the room the house makes is the lobby of an easier world (`house-session.test.ts`).
- The invitation and the game of the house keep the map, and the state says it in `invitation.map` and in each of `worlds`; an invitation or a game stored before maps has none and is Europe (`mapOf` in `house-logic.ts`, `house-logic.test.ts`).
- When it is over (the same rules as above) the house makes the room with `createForHouse(…, world)`, where `world` is the map: the lobby of a world on that map with every seat taken and its shape (`newHouseLobbyRoom` in `room-logic.ts`); the first seat is the one who invited.
- In that lobby everybody chooses a country, and the first seat starts the world, see [world.md](world.md), Together.
- The room tells the house the world's id when it has made it (`RoomReport` `world`): the game of the house keeps it as `worldId`, and from then on its people are `free` again and the state names no room for them, since the world, not the house, is where they play.
- A world that isn't started keeps its people `playing` like a round does, until a day without news.

## Removing somebody

- `remove` names a person by their id; everybody who has joined may say it (otherwise `not-joined`).
- Only somebody `free` can be removed, so no invitation, round or held shape changes; removing yourself or somebody else who isn't free answers `not-free`.
- An id that isn't in the list (any more) changes nothing and gives no error.
- The house takes whoever is on them off every socket of that browser and closes it with `CLOSE_REMOVED` (4403), so they are gone from the next state at once.
- Nothing is stored about a removed browser: it comes in again with the code or the link, as anybody does (`house-session.test.ts`).
- A browser whose connection was already lost, or another tab of it, can come in again by itself and can be removed again.

## App

- `/huis/<code>` is `HousePage.tsx`: first "Wie ben je?" with the name of last time filled in (a name is required), then the house.
- `useHouse.ts` is the connection: it asks whether the house exists, opens the socket and joins; a lost connection is tried again after 0.5 s growing to 8 s.
- The socket is closed while the page is hidden and opened again when it is visible, so the others see a person go when they put the app away.
- The house shows its code, the link to copy, who is there (shape, name, "jij", "kiest nog", the status) and the shape picker with the others' shapes disabled.
- In the list (`People.tsx`) everybody else who is `free` is a row that unfolds, one at a time, to "Uitnodigen" and "Uit het huis halen"; a row closes when its person leaves or stops being free.
- The row is a button named "Acties voor <naam>", described by the text it shows.
- "Uitnodigen" is there when you and they are free and have a shape; it sends nothing, but ticks them in "Een spel beginnen" (never more than the form allows) and puts the focus on their checkbox, or on the form's title when it can't be ticked.
- "Uit het huis halen" asks nothing and puts the focus on "Wie er is".
- Who is removed (`CLOSE_REMOVED`) sees that with only the way back to the start, forgets the house as the last one, and doesn't reconnect, also not when the page is shown again (`HousePage.test.tsx`).
- The shape chosen in the house is the shape of last time for the next room or house (`setShape`).
- `identity.ts` remembers the last house (`getLastHouse`); the start screen offers "Terug naar huis …" while it exists, and forgets it when it is gone.
- The start screen's "Maak een huis" makes one; its code field takes four letters or, once a digit is typed, six digits.
- "Een spel beginnen" (`Invite.tsx`) is for somebody free with a shape: the free people with a shape as checkboxes, the `FieldPicker` (starting from the field of the last room), in one game the `ToolsChoice` (starting from the last room's too), and "Nodig uit".
- The checkboxes stop at what the field takes; people ticked for a bigger field stay ticked, and "Nodig uit" then says "Op dit veld kunnen hooguit {count} spelers." where it says "Kies wie er meespeelt." when nobody is ticked, and sends nothing.
- The part "Bots" of "Een spel beginnen" (`InviteBots.tsx`) has a row per bot (`BotRow`, as on the screen against bots), each of which can go, and "+ Bot erbij", which says how many more can come, or "Vier bots is het meeste.", "Twaalf spelers is het meeste. Haal iemand of een bot weg." or "Op dit veld kunnen hooguit {count} spelers."
- A new bot gets the first shape nobody in the house or among the bots has, and copies the last bot's level and character (`invite-bots.ts`); a bot whose shape somebody takes meanwhile moves on to the first free one.
- The checkboxes count the bots too; "Nodig uit" with bots and nobody ticked sends nothing and says "Nodig ook iemand uit. …", and the bots stay.
- The part is hidden with "Wereld", and no bots are sent then (`HousePage.test.tsx`, in Dutch, English and Frisian).
- An invitation with bots says "met één bot" up to "met vier bots" (`house.invited.bodyBots.1` to `.4`).
- "Spellen in het huis" lists a game's bots after its people, as "Bot" or "Bot 1", "Bot 2" … (`HouseGames.test.tsx`).
- "Een spel beginnen" starts with the choice "Eén spel" or "Wereld" (`Choices`, as on the start screen); Wereld offers only fields of more than 36 cells (`allowed: isWorldField`), puts 7 × 7 with five in a row in place of a smaller field, and stops the checkboxes at the most of the chosen map (sixteen on Eurasia, eight on Europe and Asia), saying "Een wereld in Europa heeft ten hoogste 8 spelers." when more are ticked.
- With "Wereld", "Een spel beginnen" has the checkbox "Makkelijkere wereld" under the tiles, unticked at first, and sends `easier` only when it is ticked (`HousePage.test.tsx`).
- With "Wereld", "Een spel beginnen" has the tiles "Kaart" (`MapPicker`, as in Nieuwe wereld), Europa first every time, and sends the chosen map (`HousePage.test.tsx`).
- An invitation to a world says its map: "<naam> nodigt je uit voor een wereld in Azië" and "Voor een wereld in Azië op 7 × 7…" ("in Europa" for Europe, and for an invitation without a map), and the line after a yes says the world starts.
- An invitation shows "<naam> nodigt je uit" with "Speel mee" and "Nee, dank je"; after yes, and for the one who invited, a line says the house waits for the others.
- Next to the others in your invitation the list says "ook uitgenodigd" (to the one who invited just "uitgenodigd"), "uitnodiging geaccepteerd" or "uitnodiging afgeslagen", instead of their status.
- Who made or said yes to an invitation goes to the room as soon as the state has `room`; somebody who comes into the house during their round gets "Naar je spel" instead.
- The problems about an invitation (`NOTICES` in `useHouse.ts`) are news: the house stays, and the next message the person sends puts them away.
- The shape can only be changed while free.
- "Spellen in het huis" (`HouseGames.tsx`) shows the games being played, with "Kijk mee" for somebody free, the worlds, and the played ones as on Spellen, each with its link; it is not there while there is none of these.
- A world is a row under "Werelden": its players, "Wereld · <kaart> · <veld>" ("Wereld · Azië · 7 × 7") with "Bezig", "<naam> heeft gewonnen" or "Voorbij" once the world has answered, and "Bekijk" (named "Bekijk de wereld van <namen>") to `/wereld/<id>`, for everybody (`HouseGames.test.tsx`).
- In a room of a house a guest sees the game with "Je kijkt mee." and "Stoppen met kijken", which goes back to the house; the room is not remembered as the browser's room (`RoomPage.test.tsx`).
- The players see "<naam> kijkt mee" for five seconds (`ARRIVAL_MS`) and the row of guests (`Guests.tsx`), also in full screen mode; the owner has "Uitnodigen" next to a guest who can get a seat.
- An invited guest sees "<naam> vraagt of je meespeelt" under the board; after yes, "Je speelt mee vanaf de volgende ronde."
- Tests: `HousePage.test.tsx`, `HouseGames.test.tsx` and `Guests.test.tsx` (in Dutch, English and Frisian), `StartScreen.test.tsx`, `e2e/house.spec.ts` (two browsers in one house; three where one invites two, one says yes, they play and "Stoppen" goes back; three where one removes another), `e2e/house-guests.spec.ts` (a third browser watches a game of two, then plays the next round), `e2e/world-house.spec.ts` (two where one invites to a world, they choose countries, start it and come back), `e2e/house-bots.spec.ts` (two where one invites the other with a bot, and they play it to its end); stories: `HousePage.stories.tsx`, `Guests.stories.tsx`.
