# The computer player

Read this before changing how the computer plays, or the screen against it.
The decisions are in [docs/plan.md](../plan.md), Against the computer.

## Where it lives

- `chooseMove(state, player, bot, random)` (`shared/game/bot.ts`) answers with a move (a cell, and in a game with tools sometimes a `kind`), or null when it isn't that player's turn.
- It is pure like the rest of the engine, only returns a move `applyMove` accepts once its `kind` is passed on, and asks the engine who wins (`completesLine`, through `tactics.ts`, which the analysis of a game uses too).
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

- A character is only weights on what a cell is worth (`TASTES` in `bot-value.ts`): its own lines, the lines of others, a threat, and the marks of others next to the cell; `company` counts its own marks next to the cell and `breadth` the lines through the cell that already have its marks, both 0 for all but the Bouwer.
- `balanced` (Gewoon) weighs its own and other lines about evenly.
- `defender` (Verdediger) cares most about cutting off other lines.
- `attacker` (Aanvaller) cares most about its own lines.
- `wild` (Wildebras) attacks, likes a move that threatens to win at once, and, with two players, likes to sit next to your marks.
- `builder` (Bouwer) keeps its marks together and likes the cell that helps the most of its lines at once, so it builds a compact block, is in no hurry to threaten and wins late.
- The weights count with three players or more too (`crowdValue`); the look-ahead of `hard` knows nothing of `company` and `breadth`, which decide there only which moves it tries first and between equal ones.
- Taking and blocking a win belong to the level, so every character does what its level does there.
- There is no choice of character on a field of nine cells or fewer (`hasCharacters`); the computer is `balanced` there.
- A new character is a name in `BOT_CHARACTERS`, its weights, its texts, and a test with a position in which it picks the cell that suits it.

## Tools

In a game with tools (`GameConfig.tools`) the eraser and the bomb are a last defence (`bot-tools.ts`; docs/plan.md, Bom en gum).
A game without tools is played as before, with the same random numbers.

- `medium` and `hard` first take a win of their own, and block a single cell to win on with a mark.
- When the others have two or more such cells and one removal leaves them none, they make it: the eraser before the bomb, then the one that takes most from the others and least from themselves.
  A removal that opens another line of theirs doesn't count.
- When no removal does that, they play as without tools.
- `easy` uses a tool 15 times in 100 when somebody else can win: any erase or bomb that breaks a line that is about to win.
- Nobody looks ahead with tools, expects the others' tools or attacks with them.
  `hard` does not solve a small position, since the solver knows nothing of tools.
- A bomb can empty the whole field; the bot then looks at every cell.
- `bot-tools.test.ts` has these positions and plays seeded games at every level.

## What it was measured against

Computer against computer on 2026-11-28, each side starting half of the games; wins, losses and draws are those of the first named.

| Field              | medium – easy | hard – medium |
| ------------------ | ------------- | ------------- |
| 3 × 3 (200 games)  | 131 – 0 – 69  | 1 – 0 – 199   |
| 7 × 7, five (40)   | 39 – 0 – 1    | 7 – 0 – 33    |
| 15 × 15, five (20) | 20 – 0 – 0    | 19 – 0 – 1    |

Characters against each other on 2026-12-20 (Node 26, Apple silicon), wins, losses and draws of the first named, each starting half of the games, with fixed seeds.

| 15 × 15, five       | medium (100 games) | hard (12)  |
| ------------------- | ------------------ | ---------- |
| balanced – defender | 37 – 19 – 44       | 0 – 4 – 8  |
| balanced – attacker | 56 – 38 – 6        | 8 – 4 – 0  |
| balanced – wild     | 58 – 34 – 8        | 3 – 9 – 0  |
| balanced – builder  | 53 – 45 – 2        | 6 – 6 – 0  |
| defender – attacker | 38 – 36 – 26       | 6 – 6 – 0  |
| defender – wild     | 46 – 26 – 28       | 10 – 0 – 2 |
| defender – builder  | 48 – 43 – 9        | 4 – 2 – 6  |
| attacker – wild     | 56 – 42 – 2        | 6 – 6 – 0  |
| attacker – builder  | 56 – 44 – 0        | 6 – 6 – 0  |
| wild – builder      | 45 – 54 – 1        | 9 – 3 – 0  |

- On 7 × 7 with five (`medium`, 100 games) the Bouwer's wins, losses and draws are 10 – 13 – 77 against `balanced`, 6 – 18 – 76 against `defender`, 9 – 16 – 75 against `attacker` and 4 – 12 – 84 against `wild`.
- The levels stay in order with every character (`bot.test.ts`); with two Bouwers on 9 × 9 `medium` beat `easy` 12 – 0 and `hard` beat `medium` 9 – 0 with 3 draws.
- The characters are not equally strong, and which is strongest changes with the level.
- With more players the Bouwer is stronger than `balanced`: one among two `medium balanced` bots on 15 × 15 won 40 of 100 games of three (`balanced` in that seat: 28), and 15 of 60 games of four (6).
- In positions where nobody can win in one move (300 at `medium`, 60 at `hard`, out of games on 9 × 9 and 15 × 15, without chance), two characters picked different cells in 21 to 53 % at `medium` and 15 to 42 % at `hard`; the Bouwer differs from the others in 39 to 53 % at `medium` and 15 to 32 % at `hard`, least from `balanced` there.
- A move of `hard` on 19 × 19 took about 0.1 second, at most 0.4, on an Apple silicon Mac; the slowest was 0.8, solving a 5 × 5. Phones were not measured.
- Not measured: people playing against it.

### Three players or more (#135)

Measured before the Bouwer, with four characters; `bot-games.ts` moves the characters round the seats, so its numbers differ with five.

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

### Teams: battles with squires (#202)

Measured before the Bouwer: the Netherlands, Egypt and China play as it since, so the rows with the family's table have changed.

`node scripts/bot-games.ts --teams` on 2026-12-12 (Node 24.16, Apple M5), 200 games a row on 7 × 7 with five in a row, with the engine's helpers (`GameConfig.helpers`, `mover`) and the way a squire plays (`helperBot` of `shared/world/rules.ts`), so the numbers are those of the real rules; it takes several minutes (`--only "medium against easy"` plays some of the rows, `--games` another number of games).
Every number is the attacker's: games won – lost – drawn, out of 200; the margin (95 %) is about ±4 points for a share near 10 % and up to ±7 in the middle rows, so a difference of fewer than 5 points is nothing.
Nobody moved a level, a threshold or a character here, and two runs of the command gave the same numbers in every row (the time of the slowest move depends on the computer).

- The attacker always makes the first move, as in a world, and is a `medium balanced` bot at the level of the row, standing in for a person (a person has no character).
- The defender is a country of the Europe map at the row's level, and its character is the family's table (`COUNTRIES_BY_CHARACTER`); the countries of that level take turns from game to game, so every character plays.
- A squire is a country of the map too: the attacker's plays with its own character (a person leads), the defender's with the defender's (a bot country leads); both play at the level of their own country.
- "Medium helper" means a country of medium level, and so on.
- The two sides take turns and inside a side the leader and the helper take turns, so every side makes as many marks as it would alone (#195).

#### One against one, as computer.md has it

Everyone `balanced` and each side starting half of the games, as in "What it was measured against", then the same pairs with the characters of the family's table and the attacker first.

| 7 × 7, five     | Everyone balanced, starter alternating | Table characters, attacker first | computer.md (40 games) |
| --------------- | -------------------------------------- | -------------------------------- | ---------------------- |
| medium – medium | 7 – 7 – 186                            | 14 – 0 – 186                     | 36 draws in 40         |
| hard – medium   | 37 – 0 – 163                           | 72 – 0 – 128                     | 7 – 0 – 33             |
| hard – hard     | 0 – 0 – 200                            | 0 – 0 – 200                      | 40 draws in 40         |
| medium – easy   | 192 – 0 – 8                            | 196 – 0 – 4                      | 39 – 0 – 1             |

The harness gives the numbers of computer.md within the margin; the attacker wins more when it makes the first move.

#### Every pair of levels, with a medium helper

| Attacker – defender | Alone         | Attacker helped | Defender helped | Both helped  |
| ------------------- | ------------- | --------------- | --------------- | ------------ |
| easy – easy         | 112 – 55 – 33 | 175 – 9 – 16    | 16 – 138 – 46   | 69 – 33 – 98 |
| easy – medium       | 1 – 187 – 12  | 1 – 83 – 116    | 1 – 187 – 12    | 1 – 83 – 116 |
| easy – hard         | 0 – 196 – 4   | 0 – 131 – 69    | 0 – 187 – 13    | 0 – 134 – 66 |
| medium – easy       | 196 – 0 – 4   | 192 – 0 – 8     | 136 – 0 – 64    | 131 – 1 – 68 |
| medium – medium     | 14 – 0 – 186  | 8 – 1 – 191     | 14 – 0 – 186    | 8 – 1 – 191  |
| medium – hard       | 1 – 3 – 196   | 1 – 7 – 192     | 2 – 1 – 197     | 2 – 2 – 196  |
| hard – easy         | 200 – 0 – 0   | 200 – 0 – 0     | 178 – 0 – 22    | 136 – 1 – 63 |
| hard – medium       | 72 – 0 – 128  | 28 – 0 – 172    | 72 – 0 – 128    | 28 – 0 – 172 |
| hard – hard         | 0 – 0 – 200   | 1 – 1 – 198     | 45 – 0 – 155    | 11 – 1 – 188 |

#### The level of the helper, on the three pairs that matter

Rows say who has a helper and columns its level; "alone" is the same battle without.

| Medium – medium | Alone        | Easy helper  | Medium helper | Hard helper  |
| --------------- | ------------ | ------------ | ------------- | ------------ |
| Attacker helped | 14 – 0 – 186 | 4 – 83 – 113 | 8 – 1 – 191   | 31 – 1 – 168 |
| Defender helped | 14 – 0 – 186 | 148 – 2 – 50 | 14 – 0 – 186  | 2 – 5 – 193  |

| Hard – medium   | Alone        | Easy helper  | Medium helper | Hard helper  |
| --------------- | ------------ | ------------ | ------------- | ------------ |
| Attacker helped | 72 – 0 – 128 | 5 – 62 – 133 | 28 – 0 – 172  | 76 – 0 – 124 |
| Defender helped | 72 – 0 – 128 | 190 – 0 – 10 | 72 – 0 – 128  | 41 – 0 – 159 |

| Medium – easy   | Alone       | Easy helper  | Medium helper | Hard helper  |
| --------------- | ----------- | ------------ | ------------- | ------------ |
| Attacker helped | 196 – 0 – 4 | 176 – 8 – 16 | 192 – 0 – 8   | 199 – 0 – 1  |
| Defender helped | 196 – 0 – 4 | 196 – 0 – 4  | 136 – 0 – 64  | 106 – 0 – 94 |

Both sides helped, the attacker's helper in the rows and the defender's in the columns (easy, medium, hard):

| Medium – medium | Easy          | Medium       | Hard         |
| --------------- | ------------- | ------------ | ------------ |
| Easy            | 64 – 29 – 107 | 4 – 83 – 113 | 0 – 122 – 78 |
| Medium          | 137 – 1 – 62  | 8 – 1 – 191  | 3 – 8 – 189  |
| Hard            | 151 – 0 – 49  | 31 – 1 – 168 | 9 – 6 – 185  |

| Hard – medium | Easy          | Medium       | Hard         |
| ------------- | ------------- | ------------ | ------------ |
| Easy          | 104 – 17 – 79 | 5 – 62 – 133 | 0 – 109 – 91 |
| Medium        | 183 – 0 – 17  | 28 – 0 – 172 | 10 – 1 – 189 |
| Hard          | 187 – 0 – 13  | 76 – 0 – 124 | 23 – 0 – 177 |

| Medium – easy | Easy         | Medium        | Hard          |
| ------------- | ------------ | ------------- | ------------- |
| Easy          | 176 – 8 – 16 | 63 – 26 – 111 | 48 – 44 – 108 |
| Medium        | 192 – 0 – 8  | 131 – 1 – 68  | 98 – 1 – 101  |
| Hard          | 199 – 0 – 1  | 172 – 0 – 28  | 175 – 0 – 25  |

#### What it says

- Squires do not remove draws: `medium` against `medium` draws 186 games in 200 alone and 191 with a `medium` helper on one side or both, and `hard` against `hard` draws 200 alone and 198 with a `medium` helper for the attacker (a helper weaker than the defender's level gives the attacker 45 wins, 155 draws).
- Draws go down only where the two sides differ in strength, and then one side wins: a `medium` country helped by a `hard` squire against a `medium` attacker holds 193 draws in 200, and an `easy` squire gives the attacker 148 wins.
- A squire as strong as its leader changes little (medium – medium 14 → 8 wins with a medium squire, a difference of the size of the margin; hard – hard 0 → 1).
- Choosing a squire is worth something, both ways.
  A medium attacker wins 31 games of 200 with a hard squire and 8 with a medium one, and loses 83 with an easy one (with none: 14 and 0).
  A hard attacker against a medium country wins 72 alone, 76 with a hard squire, 28 with a medium and 5 with an easy one (which loses 62): half the marks are the squire's, so a squire weaker than its leader pulls the side down.
  A step in the squire's level is 10 to 40 points, so the attacker's choice matters most when the squire is weaker than the leader or the opponent.
- A weak country with a helper draws more and loses less: `medium` against `easy` wins 196 in 200 alone, 136 when the easy country has a `medium` helper and 106 with a `hard` one (an `easy` helper changes nothing).
  Giving a country a helper weaker than itself costs it the battle: a `medium` country with an `easy` helper loses 148 in 200 to a `medium` attacker.
- The defender's helper is only there when a bot country has taken a player's countries, so it is the rarer case; there it makes a country with a stronger squire than itself nearly unbeatable for an equal attacker (medium – medium, hard helper: 2 wins in 200).
- The attacker is a bot standing in for a person: how people play with a squire is not measured, and which squire they choose is theirs.

The slowest move with two bots on one side, with nobody else using the computer: `hard` took 10.0 ms (hard – hard, a medium helper on the attacker's side) against 10.2 ms alone, and `easy` and `medium` at most 0.3 ms with and without helpers.
The bots spend a fixed number of positions, so a helper only adds the moves of one more bot, never time to a move; while other work was running on the same computer a move took up to 66 ms once.
Phones were not measured.

#### Recommendation for Vincent

Proposals only; none of this is changed.

- Keep the levels, the thresholds and the default field of 7 × 7 with five in a row: with squires a battle between equal leaders is as drawn as before, and no level needs to move because of them.
- Keep "the strongest squire is chosen already": an easy squire costs a medium attacker up to 80 more lost games in 200, so the default should be the best squire, and a person who picks another one picks it knowingly.
  A proposal for the choice screen (#200): show the level of each squire next to its name, so that the 10 to 40 points the choice is worth are visible.
- The draws are not helped by squires, so the question of #203 (a country's character varying per battle) stands as it was; this measurement says nothing against C ("wait until the family has played worlds with squires") and nothing for A or B, since a person with a squire was not measured.
- A bot country with a hard squire is much stronger than the same country alone (a medium country against a hard attacker: 72 wins of 200 for the attacker alone, 41 helped); if that is too strong when a bot takes your countries, the defender's helper could be capped at its leader's level, which a later issue could decide.

### Which character against which (#269)

`node scripts/bot-games.ts --advice` and `node scripts/bot-games.ts --advice --only 15x15` on 2026-12-27 (Node 24.24, Apple M5, 400 games a row, a few minutes each); two runs gave the same numbers (not run on Node 26).
It plays an attacker of each of the five characters against a defender of each of the five, for the nine pairs of levels (`easy`, `medium` and `hard` against the same), on 7 × 7 with five in a row, the attacker making the first move as in a battle; `--only 15x15` plays 15 × 15 with five in a row at `medium` against `medium`.
Every game has its own seed (the same for every row), a bot stands in for the person, and no level, taste or rule was changed.
The full output, row by row, is in `docs/reference/character-matchups-7x7.txt` and `character-matchups-15x15.txt`.

The margin is the 95 % interval (Wilson) of the share of wins: with 400 games it is about ±2.5 points for a share near 10 % and ±5 in the middle; summed over the five defenders (2000 games) about ±1.5 near 10 % and ±2 in the middle.
"Clearly" means that the interval of one attacker character lies wholly above (`more`) or below (`less`) those of all four others; a difference smaller than the margin is nothing.

Wins – losses – draws of the attacker, summed over the five defender characters (2000 games a cell), 7 × 7, five in a row:

| Levels (attacker against defender) | balanced         | defender               | attacker         | wild                | builder                 |
| ---------------------------------- | ---------------- | ---------------------- | ---------------- | ------------------- | ----------------------- |
| easy against easy                  | 1116 – 635 – 249 | 943 – 672 – 385 (less) | 1127 – 679 – 194 | 1048 – 681 – 271    | 1033 – 781 – 186        |
| easy against medium                | 2 – 1834 – 164   | 1 – 1787 – 212         | 10 – 1848 – 142  | 3 – 1881 – 116      | 8 – 1935 – 57           |
| easy against hard                  | 0 – 1954 – 46    | 0 – 1940 – 60          | 0 – 1958 – 42    | 0 – 1974 – 26       | 0 – 1982 – 18           |
| medium against easy                | 1967 – 0 – 33    | 1887 – 0 – 113 (less)  | 1972 – 4 – 24    | 1953 – 1 – 46       | 1977 – 7 – 16           |
| medium against medium              | 213 – 28 – 1759  | 100 – 9 – 1891 (less)  | 214 – 84 – 1702  | 154 – 50 – 1796     | 295 – 190 – 1515 (more) |
| medium against hard                | 1 – 77 – 1922    | 0 – 37 – 1963          | 10 – 241 – 1749  | 2 – 290 – 1708      | 4 – 653 – 1343          |
| hard against easy                  | 1999 – 0 – 1     | 1996 – 0 – 4           | 1996 – 0 – 4     | 1995 – 0 – 5        | 2000 – 0 – 0            |
| hard against medium                | 971 – 0 – 1029   | 573 – 0 – 1427 (less)  | 974 – 2 – 1024   | 865 – 0 – 1135      | 985 – 0 – 1015          |
| hard against hard                  | 0 – 0 – 2000     | 0 – 0 – 2000           | 1629 – 0 – 371   | 2000 – 0 – 0 (more) | 0 – 0 – 2000            |

15 × 15, five in a row, `medium` against `medium` (2000 games a cell): `balanced` 1110 – 607 – 283, `defender` 610 – 544 – 846 (less), `attacker` 1111 – 807 – 82, `wild` 916 – 903 – 181, `builder` 1118 – 845 – 37.

- **The Verdediger is the one that stands out, downwards.** As attacker it wins clearly less than the others at `easy` against `easy`, `medium` against `easy`, `medium` against `medium` (5 % of the games, against 9 to 16 %), `hard` against `medium` (29 %, against 41 to 51 %) and on 15 × 15 (31 %, against 44 to 58 %). It draws instead, so it rarely loses either.
- **Nothing stands out upwards in the same way.** `balanced`, `attacker` and `builder` lie within each other's margin in `hard` against `medium`, in `easy` against `easy` and on 15 × 15; the Wildebras is a little lower in `hard` against `medium` (41 to 45 %, against 46 to 51 %) and on 15 × 15 (44 to 48 %, against 53 to 58 %), but not below all four others.
- **`medium` against `medium`, 7 × 7: the Bouwer wins more** (13 to 16 % of the games, `balanced` and `attacker` 9 to 12 %), but 76 % of all games are drawn and the Bouwer also loses 10 % of them: a gain of about four points in a game that is mostly drawn.
- **`hard` against `hard` is not a share.** A `hard` bot plays almost the same game every time, so the 400 games of a row are mostly one game repeated (400 – 0 – 0 or 0 – 0 – 400) and the margin means nothing. What it shows is exact: a `hard` `wild` wins against every `hard` defender, a `hard` `attacker` beats four of five defenders every time and wins 29 of 400 games against the fifth (the Verdediger), drawing the rest, `balanced`, `defender` and `builder` draw everything. That is how a bot with look-ahead and that taste plays, not what a person can do.
- **Against a stronger defender nobody wins** (`easy` or `medium` against `hard`, `easy` against `medium`: at most 1 % wins), and against an `easy` defender everybody wins (`medium` or `hard` attacker: 94 to 100 %); no character changes that, except that the Verdediger is a little weaker against `easy`.
- The attacker's character against a particular defender character shows differences in single rows (400 games), most of them within the margin; the only ones beyond it are the Verdediger's as attacker and the strength of the defender's character: a `builder` defender at `medium` loses to a `hard` attacker in about 70 % of the games (any attacker character but the Verdediger), against 40 to 50 % for the other defenders. That is about the country, which the card already says through its level and character, not about which way of playing to advise.

#### Recommendation for the Analyst (#270)

- **A tip that rests on this table can be one sentence at most: "don't play like the Verdediger"**, that is, don't only block. It holds at every level pair where someone can win at all (its interval lies wholly below those of the other four) and on 15 × 15. It says nothing per country.
- **A tip per defender character cannot be made.** For none of the five defender characters does one attacker character beat the other three at the same level pair beyond the margin, except the Bouwer at `medium` against `medium` (a small gain in games that are mostly drawn, and not on 15 × 15), and the `hard` against `hard` cases, which are single fixed games.
- Where the answer is "nothing stands out": every pair with an `easy` or `hard` defender at `medium` or below, `hard` against `medium` among `balanced`, `attacker`, `builder`, and 15 × 15 among `balanced`, `attacker` and `builder`.
- If #270 is built at all, it is the one sentence above, the same for every country; a tip that says "this country is weak against builders" is not supported by these numbers, so #270 can be closed unbuilt if a general sentence is not worth a card.
- Not measured: a person's play (a bot of a character stands in), more levels than three, tools and squires.

### Tools: the eraser and the bomb (#227)

Measured before the Bouwer, with four characters.

`node scripts/bot-games.ts --tools` on 2026-12-19 (Node 24.16, Apple M5), with fixed seeds.
100 games a row, two `hard` 40 on 7 × 7 and 12 on 15 × 15, twelve players 20:
`--only` picks those rows, with `--games 40 --only 7x7,five2hard`, `--games 12 --only 15x15,five2hard` and `--games 20 --only 19x19`.
"Turns" counts a tool move as a turn; erasers and bombs are the number used in a game; "without / with" is the same row without and with tools.

| Field         | Players         | Won without / with | Turns     | Erasers, bombs with |
| ------------- | --------------- | ------------------ | --------- | ------------------- |
| 7 × 7, five   | 2 easy          | 86 % / 90 %        | 24 / 27   | 0.1, 0.2            |
| 7 × 7, five   | 2 medium        | 14 % / 2 %         | 31 / 49   | 0.2, 0.1            |
| 7 × 7, five   | 2 hard          | 50 % / 0 %         | 23 / 53   | 0.5, 0.5            |
| 7 × 7, five   | medium and easy | 97 % / 95 %        | 14 / 16   | 0.1, 0.1            |
| 7 × 7, five   | 3 medium        | 14 % / 1 %         | 40 / 61   | 2.2, 1.6            |
| 15 × 15, five | 2 easy          | 100 % / 100 %      | 23 / 26   | 0.2, 0.3            |
| 15 × 15, five | 2 medium        | 85 % / 56 %        | 64 / 141  | 1.2, 1.0            |
| 15 × 15, five | 2 hard          | 92 % / 92 %        | 62 / 88   | 1.5, 1.5            |
| 15 × 15, five | medium and easy | 100 % / 100 %      | 13 / 14   | 0.1, 0.1            |
| 15 × 15, five | 3 medium        | 99 % / 98 %        | 45 / 70   | 2.9, 2.9            |
| 19 × 19, five | 12 easy         | 0 % / 0 %          | 287 / 361 | 0.0, 0.1            |
| 19 × 19, five | 12 medium       | 0 % / 0 %          | 335 / 429 | 11.5, 10.7          |
| 19 × 19, five | 12 hard         | 0 % / 0 %          | 331 / 418 | 11.9, 11.6          |

- The rest of every game that isn't won is a draw.
- Defending with tools makes games between equal bots longer and more often drawn: on 7 × 7 two `medium` or `hard` bots, or three `medium`, hardly ever win any more.
- `medium` still beats `easy` about as often: on 7 × 7 it wins 97 games in 100 without tools and 95 with them, on 15 × 15 all 100 both ways, and `easy` wins none.
- The slowest move with twelve players went from 1.8 to 1.9 ms at `medium` and from 1.9 to 5.8 ms at `hard`; `easy` did not get slower.
- People playing with tools against bots were not measured.

## Reading a player (#257)

`readPlayStyle` (`shared/play-style.ts`, pure, tested in `play-style.test.ts`) guesses which character and level of the computer player a person plays like, from their games.
Decisions are in [docs/plan.md](../plan.md), Against the computer, "Reading a player".

- A game is a `RecordedGame`: the config, the moves and which seat is the player's. Nothing else is kept, never a name or token.
- It counts when the player made at least five moves (three on a field of nine cells or fewer) and the game has no tools and no helpers; the characters know nothing of those (`countsForStyle`).
- Per game `featuresOf` replays the moves and, in every position of the player in which they could neither win nor had to block, ranks the empty cells near the marks (`nearby`) by each character's own `TASTES` (`cellValue`, `crowdValue` with three players or more) and notes whether the chosen cell came in best, second, third or lower.
- It also counts the wins and blocks that were missed. Features are shares within the player's own game, so they compare across field sizes.
- The character is the taste whose ranking explains the choices best, the level the one whose missed wins and blocks and rank shares fit best; the level is read first, from a rough guess of the character, and both are read again from each other.
- Only the level is read on a field of nine cells or fewer. Fewer than three games (`MIN_GAMES`) give no reading; the newest eight (`MAX_GAMES`) are read, and below eight the card says "voorlopig".
- The tables it compares with are `shared/play-style-model.ts`, made by `node scripts/play-style-train.ts` from bots of every character and level against random opponents (40 games per bot and field; 7 × 7 and 15 × 15 with two players, 15 × 15 with three, 3 × 3); do not edit them by hand, and make them again when a taste (`TASTES`), a level or the rules a bot plays by change.
- The device keeps the last eight games in `src/stats/playStyleRecord.ts` (localStorage with a fallback to memory; the same game is kept once) and the card "Zo speel jij" (`PlayStyleCard.tsx`, the top of Statistieken) reads them. `playStyleRecord.test.ts` checks that keeping, reading and clearing send nothing.
- `LocalPlay` keeps a finished game with `recordAs` (on `/bot` the player's own shape; on `/samen` the shape chosen under "Wie ben jij?", none for "Niemand van ons"), `OnlineGame` one of the player's own seat; a battle of a world against bots is not kept.

What it was measured at (`node scripts/play-style-train.ts` on 2026-12-23, Node 24.24, bots only, eight games a reading, 5,400 readings of the games of a second seed, chance 20 % for the character and 33 % for the level):

| Read from eight games | Right |
| --------------------- | ----- |
| level                 | 97 %  |
| level within one step | 100 % |
| character             | 60 %  |
| character at `easy`   | 35 %  |
| character at `medium` | 97 %  |
| character at `hard`   | 48 %  |

- A person was never measured: the card is a guess, and its words say so ("Lijkt het meest op", "nog niet zeker" at `easy` and `hard`, where the character is read worse).
- With people the level mostly tells how many wins and blocks they miss: a careless player reads as `easy`. In a test where bots played any cell near the marks in 3 of 10 moves the character fell to 30 % and the level to 44 % (the Researcher, #257), so the level is worded as playing like a bot, never as strength.
- The tables pool the fields; the Researcher's per-field tables read `hard` a little better (68 %).
