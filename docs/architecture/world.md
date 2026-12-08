# World

Read this before changing `shared/world/` or anything that plays a world.
The decisions are in [docs/plan.md](../plan.md), World and The rules of a world.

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
- `worldDays` counts the days on the calendar in the Netherlands from the start to the end (or to now), with `dayNumber` of `shared/stats.ts`: 0 on the same day.
