# The computer player

Read this before changing how the computer plays, or the screen against it.
The decisions are in [docs/plan.md](../plan.md), Against the computer.

## Where it lives

- `chooseMove(state, player, bot, random)` (`shared/game/bot.ts`) answers with a cell, or null when it isn't that player's turn.
- It is pure like the rest of the engine, only returns a move `applyMove` accepts, and asks the engine who wins (`completesLine`, through `tactics.ts`, which the analysis of a game uses too).
- It takes its chance from the generator it is given: the same position and numbers give the same move.
- It spends a fixed number of positions, never a time, so a slow device plays the same game as a fast one.
- On one screen it runs in the app, in a Web Worker (`src/play/think.ts`, `bot.worker.ts`), with the page itself as the fallback.
- In a room it runs on the server, in the room's Durable Object, see [server.md](server.md), Bots in a room.
- What both know about bots is in `shared/bots.ts`: `MAX_BOTS`, the first free shape, the even-handed bot on a small field (`playedAs`) and the pauses.
- `src/play/ComputerGame.tsx` is the screen "Tegen een bot" at `/bot` (`/computer` before); the game itself is `LocalPlay.tsx`, the same as on `/samen`.
- `useComputerMove.ts` asks the bot whose turn it is for a move, one bot at a time, and plays it after a pause (`botPause` in `shared/bots.ts`, which a room uses too): the first bot after you waits `thinkingPause` (0.6 to 1 second on nine cells, 0.9 to 1.3 elsewhere), a bot after a bot 0.5 to 0.7 seconds (`ComputerGame.test.tsx` with fake timers).
- While it is a bot's turn the board is not interactive.
- The status line names the bot ("Bot 2 denkt na…", "Bot 2 heeft gewonnen!") and says where it played, for who can't see the board.
- Nothing of a game against bots is saved: it is not in the played games or the statistics.
- The screen has a choice at the top between "Eén spel" (all of this page) and "Wereld", where the countries of a world are the bots and a game is a battle; see [world.md](world.md), Playing a world.

## The screen against bots

- From top to bottom: the field, "Wie speelt er mee?" (`BotList.tsx`), "Wie begint?", "Kies je vorm" and Start.
- The list has you, then one row per bot; a row (`BotRow`, which a room's seats use too) is a button that unfolds to "Hoe sterk", "Karakter", "Speelt met: … · Aanpassen" and "Weghalen", one row at a time, as a person's row in the house does.
- The choices are pure functions in `bots.ts` (`addBot`, `removeBot`, `takeShape`, `botRoom`, `turnOrder`), tested in `bots.test.ts`.
- There is one bot at the start, `medium` and `balanced`, and never fewer; with one bot there is no "Weghalen".
- A new bot copies the level and character of the last one, comes folded, and gets the first shape in the order of `SHAPES` that nobody has; the focus goes to its row and a polite status says "Bot 3 erbij: Gemiddeld, Gewoon".
- "Weghalen" moves the focus to the next row, or else to "+ Bot erbij", or to the sentence under it when that is off.
- If you take a bot's shape, that bot takes the first shape nobody has.
- A bot's own shape picker leaves out the shapes of you and the other bots (`without` of `ShapePicker`).
- Four bots at most (`MAX_BOTS`), and no more players than the field takes, you included (`maxPlayers`); the sentence under "+ Bot erbij" says how many more can come or why none can.
- Bots that no longer fit a smaller field stay, and Start puts the focus on that sentence instead of starting (docs/plan.md, Against the computer).
- Bots are "Bot 1", "Bot 2" … in the order of the list, numbered again after a removal, and just "Bot" when there is one; the turn order is the list, after you or before you, and a rematch moves the start one player on.
- On a field of nine cells or fewer a row shows only the level, and the bot plays `balanced`; its character is kept for a bigger field.
- The screen takes the whole column (`.choose-bots`), so that in an open row "Hoe sterk" and "Karakter" sit side by side where the row is 34 rem wide or more (a container query); opening a row is not animated.
- The board's label has a line per bot: "Bot 2: Moeilijk, Aanvaller", or only the level on a small field.

## Levels: how well it plays

| Level    | Its own win            | A win of somebody else      | Otherwise                                                                                                       |
| -------- | ---------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `easy`   | takes it 8 times in 10 | blocks it half of the times | half of the time any cell near the marks, else one of the five its character likes best                         |
| `medium` | takes it               | blocks it                   | one of the three cells its character likes best, mostly the best; with more players a strike first              |
| `hard`   | takes it               | blocks it                   | solves a small position, finds a win by threats, or looks ahead; with more players a strike, else the best cell |

- "A win of somebody else" is that of the first player in turn order who has one.
- `hard` solves a position of two players with at most 36 cells and 12 empty ones, so it can't be beaten on 3 × 3 (`bot.test.ts` plays every game against it).
- Otherwise, with two players, it looks for a forced win by threats, searches a few moves ahead (alpha-beta over the best cells) and avoids handing the other a forced win.

## With three players or more

- Every other player blocks a win in one before it comes round again, so a mark that makes one or two winning cells is blocked: with n players a win needs a mark that makes n winning cells at once, a _strike_.
- Before #135 `medium` and `hard` cut off every line they saw, and every game of three or more of them was a draw (the table below).
- With three players or more `medium` and `hard` play for a strike (`bot-many.ts`); with two players, and at `easy`, nothing changed.
- A strike is taken like a win, after taking a win and blocking one.
- Otherwise a cell is worth its own lines (a line it makes one short of winning only a tenth: it is blocked at once), the cells it makes more promising for a strike later (`potentialOf`: for every empty cell the winning cells a mark there would make), and a strike of somebody else it stops, as much as the character defends.
- Lines of others that are no strike yet are left alone: the others block them, and cutting them off was what made every game a draw.
- `hard` plays the best of those cells, `medium` one of its three best, as with two players.
- The Wildebras still likes a move that threatens to win, but doesn't sit next to the others' marks: that cut off so many lines that games of four were won half as often (docs/plan.md, Against the computer).
- `bot.test.ts` has a position where a strike is taken, the defender stops one and the attacker builds on its own line, and a test that of ten seeded games of three `medium` bots on 15 × 15 at least one is won.

## Characters: what it likes to do

- A character is only weights on what a cell is worth (`TASTES` in `bot-value.ts`): its own lines, the lines of others, a threat, and the marks of others next to the cell.
- `balanced` (Gewoon) weighs its own and other lines about evenly.
- `defender` (Verdediger) cares most about cutting off other lines.
- `attacker` (Aanvaller) cares most about its own lines.
- `wild` (Wildebras) attacks, likes a move that threatens to win at once, and, with two players, likes to sit next to your marks.
- Taking and blocking a win belong to the level, so every character does what its level does there.
- There is no choice of character on a field of nine cells or fewer (`hasCharacters`); the computer is `balanced` there.
- A new character is a name in `BOT_CHARACTERS`, its weights, its texts, and a test with a position in which it picks the cell that suits it.

## What it was measured against

Computer against computer on 2026-11-28, each side starting half of the games; wins, losses and draws are those of the first named.

| Field              | medium – easy | hard – medium |
| ------------------ | ------------- | ------------- |
| 3 × 3 (200 games)  | 131 – 0 – 69  | 1 – 0 – 199   |
| 7 × 7, five (40)   | 39 – 0 – 1    | 7 – 0 – 33    |
| 15 × 15, five (20) | 20 – 0 – 0    | 19 – 0 – 1    |

| 15 × 15, five       | medium (100 games) | hard (12)  |
| ------------------- | ------------------ | ---------- |
| balanced – defender | 43 – 15 – 42       | 0 – 5 – 7  |
| balanced – attacker | 54 – 44 – 2        | 10 – 2 – 0 |
| balanced – wild     | 62 – 28 – 10       | 1 – 11 – 0 |
| defender – attacker | 36 – 46 – 18       | 6 – 6 – 0  |
| defender – wild     | 33 – 32 – 35       | 9 – 0 – 3  |
| attacker – wild     | 47 – 52 – 1        | 6 – 6 – 0  |

- The levels stay in order with every character (`bot.test.ts`).
- The characters are not equally strong, and which is strongest changes with the level.
- In positions where nobody has to win or block, two characters picked different cells in 32 to 55 % of them at `medium` and 15 to 43 % at `hard`; `attacker` and `wild` are the closest at `hard`.
- A move of `hard` on 19 × 19 took about 0.1 second, at most 0.4, on an Apple silicon Mac; the slowest was 0.8, solving a 5 × 5. Phones were not measured.
- Not measured: people playing against it.

### Three players or more (#135)

`node scripts/bot-games.ts` on 2026-12-08 (Node 24.16, Apple M5), 100 games a row with fixed seeds, the seats and characters moving round each game; before is `main` without #135, after is with it.
"Person" is a `medium balanced` bot standing in for a person, against a `medium balanced` and a `medium defender`; the slowest move is the fastest of three timings of it.

| Field         | Players               | Won before | Won after | Moves after | Wins after                 | Slowest move after |
| ------------- | --------------------- | ---------- | --------- | ----------- | -------------------------- | ------------------ |
| 15 × 15, five | 3 medium              | 0 %        | 99 %      | 45          |                            | 0.9 ms             |
| 15 × 15, five | 3 hard                | 0 %        | 99 %      | 44          |                            | 0.3 ms             |
| 15 × 15, five | 4 medium              | 0 %        | 38 %      | 160         |                            | 0.6 ms             |
| 15 × 15, five | 4 hard                | 0 %        | 38 %      | 158         |                            | 0.3 ms             |
| 19 × 19, five | 3 medium              | 0 %        | 100 %     | 43          |                            | 0.6 ms             |
| 19 × 19, five | 3 hard                | 0 %        | 100 %     | 41          |                            | 0.4 ms             |
| 19 × 19, five | 4 medium              | 0 %        | 53 %      | 205         |                            | 0.9 ms             |
| 19 × 19, five | 4 hard                | 0 %        | 49 %      | 210         |                            | 0.8 ms             |
| 7 × 7, five   | 3 medium              | 0 %        | 14 %      | 40          |                            | 0.1 ms             |
| 7 × 7, five   | 3 hard                | 0 %        | 29 %      | 36          |                            | 0.1 ms             |
| 15 × 15, five | person and 2 medium   | 0 %        | 99 %      | 45          | person 39, medium 60       | 0.7 ms             |
| 15 × 15, five | hard, medium and easy | 7 %        | 100 %     | 28          | hard 56, medium 44, easy 0 | 0.3 ms             |
| 15 × 15, five | 3 easy                | 95 %       | 95 %      | 69          |                            | 0.8 ms             |
| 15 × 15, five | 4 easy                | 36 %       | 36 %      | 151         |                            | 0.4 ms             |
| 15 × 15, five | 8 easy                | 0 %        | 0 %       | 177         |                            | 0.8 ms             |
| 19 × 19, five | 5 easy                | —          | 24 %      | 261         |                            | 1.0 ms             |
| 19 × 19, five | 6 easy                | —          | 8 %       | 285         |                            | 0.9 ms             |
| 19 × 19, five | 7 easy                | —          | 4 %       | 288         |                            | 0.9 ms             |
| 19 × 19, five | 8 easy                | 0 %        | 0 %       | 294         |                            | 1.1 ms             |
| 19 × 19, nine | 8 easy                | 0 %        | 0 %       | 183         |                            | 1.8 ms             |
| 19 × 19, five | 5 medium              | —          | 5 %       | 326         |                            | 1.0 ms             |
| 19 × 19, five | 6 medium              | —          | 0 %       | 335         |                            | 1.0 ms             |
| 19 × 19, five | 7 medium              | —          | 0 %       | 336         |                            | 0.9 ms             |
| 19 × 19, five | 8 medium              | 0 %        | 0 %       | 334         |                            | 1.3 ms             |
| 19 × 19, nine | 8 medium              | 0 %        | 0 %       | 283         |                            | 1.0 ms             |
| 19 × 19, five | 5 hard                | —          | 4 %       | 327         |                            | 0.7 ms             |
| 19 × 19, five | 6 hard                | —          | 0 %       | 336         |                            | 0.7 ms             |
| 19 × 19, five | 7 hard                | —          | 0 %       | 338         |                            | 1.0 ms             |
| 19 × 19, five | 8 hard                | 0 %        | 0 %       | 338         |                            | 0.9 ms             |
| 19 × 19, nine | 8 hard                | 0 %        | 0 %       | 285         |                            | 0.9 ms             |

- The target of #135 is met: three or four `medium` or `hard` bots win 38–100 % of games on 15 × 15 and 19 × 19 (at least 30 %), three on 7 × 7 14 and 29 % (at least 10 %), the stand-in for a person 39 % (at least 10 %), `hard` wins more than `medium` and `medium` more than `easy`, and no move took more than 1.8 ms with three to eight players on 19 × 19 (at most 5 ms).
- Three players almost always have a winner, in about 45 moves; four players about half of the time, after 160–210 moves.
- With more players a strike needs more winning cells at once: five `medium` or `hard` bots on 19 × 19 win 4–5 % of games, six to eight never, and `easy` wins fewer the more players there are.
- The limit of players allows twelve on 15 × 15 and 19 × 19, so a game of five or more bots will mostly be a draw.
- "—": the row was added after the measurement before.
- `easy` is unchanged, and so are games of two players.
- On a busy computer a single move once took 13.5 ms; the same games alone took at most 1.0 ms.
