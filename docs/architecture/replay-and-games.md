# Replay and played games

Read this before changing the replay or the pages of played games.
The decisions are in [docs/plan.md](../plan.md), Decisions (games can be watched again, who may see a game).

- `src/replay/Replay.tsx` looks at a game again, given a config and its moves (and optionally who sat where).
- It only reads the game with the engine's `replayGame` and `stateAfter`, so it works for any field and any number of players.
- A game that ended in a draw with cells left shows "Gelijkspel! Niemand kan meer winnen." at its last step; a game stored before that, played on to a full field, shows the same.
- It has buttons, a slider, the arrow keys, Home and End, and an autoplay.
- Autoplay has one speed: `STEP_MS`, 1.2 seconds a step. A shape takes at most a second to write, so a step is done, and rests a moment, before the next begins. There is no choice of speed.
- Step buttons have a triangle and a bar (◀| and |▶), the jumps to the start and end two triangles (|◀◀ and ▶▶|), and play is alone a round, solid, bigger button in the middle (two bars while it plays), so none is taken for another.
- A look may not make play a pill or a square: `Replay.css` holds it above the looks.
- Both the game on one screen and a room offer the replay with "Kijk terug" once a game is over, next to "Stoppen". A game on one screen is never kept, so its replay is gone when it is left; a game in a room stays in the list of everybody who played it, also of someone who left.
- `src/games/`: `GamesPage` (`/spellen`) lists the finished games of this browser; `GamePage` (`/spel/<id>`) opens one with the replay, the link to copy and "Speel opnieuw". Both go through `games/api.ts`.
- A bot is called "Bot" when the game had one, and "Bot 1", "Bot 2" … in the order of the players when it had more, never by a typed name.
  The list, the page of a game and its replay all call it so (`GamesPage.test.tsx`, `GamePage.test.tsx`).
- The page of a game with bots lists its players above the replay, each bot with its level and, on a field of more than nine cells, its character ("Bot 1 (hart) · Moeilijk · Aanvaller"), in the words of the screen against the computer.
  A game without bots shows no such list (`GamePage.test.tsx`).
- "Speel opnieuw" makes a new room, since every game is still the classic one; once the field and shapes can be chosen it should start a room with the same config.
- A link to a game that doesn't exist, or can't be read, says so.

## Games with bom en gum

A game whose `config` has `tools` (the eraser and the bomb); every other game reads as it did.

- A step with a tool shows the ghosts and, on a single step forward, the animation of the game screen: the replay draws the same `Board`.
  A step back or a jump over several steps animates nothing.
- The status line of such a step is "Zet 12: bom van Sanne, 3 weg" or "Zet 12: gum van Sanne", with a full sentence for a screen reader that names every pawn that went (`toolSaid`).
  The cell the tool was aimed at is not marked as the move just made.
- No ranks, list of judged moves or summary, and no "Bekijk samenvatting" at the end of a game, on one screen or in a room.
- The page of a played game says "met bom en gum", counts "beurten" (a tool turn is a turn) and says why nothing is judged.
- Stories: "Met bom en gum" in `Replay.stories.tsx`, "Potje met bom en gum" in `GamePage.stories.tsx`.
- Checked by `ReplayTools.test.tsx`, `GamePage.test.tsx` and `useTools.test.tsx`.

## Battles with squires

A battle of a world in which a side had a helper (a schildknaap): `config.helpers` names the sides, and the helper's moves carry `helper: true` (see [game-engine.md](game-engine.md)).
The reasons are in [docs/plan.md](../plan.md), Squires.

- Everything here is for a config with `helpers`; every other game reads as it did (`GamePage.test.tsx`, `Replay.test.tsx`).
- The replay shows the two sides above the field with the groups of the battle (`Sides`), each with its helper and how its countries play; the side whose move is shown, or that won, is marked.
- The status line says each move in words, "Zet 6: Duitsland, kruis, rij 2, kolom 4", with a helper's picture dotted; at the end it says the last move above the result.
- A helper's marks are drawn and its cells named as in the battle ([board.md](board.md), A helper's marks).
- The rank under the slider and the list of judged moves name who made the move, the helper by its own name.
- The summary has a block per side with the leader's moves only, and says "Duitsland telt hier niet mee." when that side's helper moved.
- The page of a played game takes the sides from the stored players (`helper` with its country and bot), and leaves out the list of players, which the groups replace.
- "Kijk terug" straight after a battle gives the replay the sides as the battle called them (`team`), so the person is "Jij" there; the page of the game calls them by the typed name, or the shape.
- The summary calls the person by their shape also then ("Kruis · 3 zetten"): its sentences are in the third person, which "Jij" doesn't fit in every language.
- Stories: "Met schildknapen" (also dark, on a phone, on the summary and after an attack) in `Replay.stories.tsx`, "Potje met schildknapen" in `GamePage.stories.tsx`.
- Checked by `ReplayTeam.test.tsx`, `GamePage.test.tsx`, `BattleTeam.test.tsx` and `stats.test.ts`.

## Worlds in Spellen

- `Worlds` (`src/games/Worlds.tsx`) is the part "Werelden" of Spellen, above the played games; it is there only when `GET /api/worlds` lists a world for this browser, and a failure of that call shows nothing and leaves the games as they are.
- A card per world: the worlds that are going first, then the ones that ended, each in the server's order (changed last first).
- A world's card has its map's name as its title ("Azië", "Europa"), then for a shared one the others ("Met Sanne en Ties"), and where you began ("Jij vanuit Japan").
- A world that is going says your countries and the field in short ("3 van 48 landen · 7 × 7", or the name of its outline), your lives (`Hearts`) and "Verder spelen".
- A world that ended says "Gewonnen!" when you hold every country and "Voorbij" otherwise, also for the others of a shared world somebody won, with your countries, the day it ended and "Bekijk".
- The whole card is one link to `/wereld/<id>` and its words are its name; "Verder spelen" and "Bekijk" only look like buttons.
- The small map (`WorldMini`) is `aria-hidden`, has nothing to press, and paints with `paint.ts` and the classes of the world screen, so it has the same colours in every look.
- The small map is the world's own map, in a frame of its proportions (Asia's and Eurasia's wider than Europe's), and a map's file is fetched (`loadWorldMap`) only when a world on it is listed; until it is there, or when it doesn't come, a card shows its words next to an empty frame (`GamesPage.test.tsx`).
- On a screen of 64rem or wider two cards sit side by side and the part is wider than the page's column; not in the playful look, where the page is one card.
- The page of a battle of a world (`worldId` in the `StoredGame`) calls the bot by its country in the list of players ("Frankrijk · Moeilijk · Wildebras"), the replay and the summary (`keptNames`), and links to the world with "Naar de wereld".
- Stories: "Werelden", "Twee werelden op een telefoon", "Werelden op twee kaarten" (also on a phone) and "Zonder werelden" in `GamesPage.stories.tsx`, "Potje van een wereld" in `GamePage.stories.tsx`; their worlds are made with the rules and the server's `summaryOf` (`worlds-fixture.ts`).
- Checked by `GamesPage.test.tsx` and `GamePage.test.tsx` in Dutch, English and Frisian, and by `e2e/world.spec.ts`.

## Ranks and the summary

Read this before changing how a game is judged or shown; the rules and the reasons are in [docs/plan.md](../plan.md), Decisions (the moves of a finished game are ranked), and the engine part is in [game-engine.md](game-engine.md).

- `Replay` ranks the moves of the game it shows, always (except a game with bom en gum, above): it only ever shows a finished game. Nothing about ranks is shown while a game is played.
- The analysis is never stored or sent: no field in `StoredGame`, no endpoint, and the page of a game asks for the game only (`GamePage.test.tsx`).
- `useAnalysis` runs an `Analyser` (`analyse.ts`): the real one, `analyseOffThread`, uses one Web Worker (`analysis.worker.ts`) for every game, and does the work on the page only when there is no worker or it fails. A test or a story passes its own `analyse` prop; `analyse.test.ts` fakes the worker.
- `keptSolver.ts` keeps one `Solver` per field (size and winning length) where the analysis runs, so a 3 × 3 is solved once.
- While it works the line under the slider says "Zetten beoordelen…" and everything else works; the list and the summary appear when it is there.
- The line under the slider has the rank of the move just made (`{name} · {symbol} {rank}`), "(minder zeker)" for a tactical one, and, for a mistake or a blunder, "Beter was: …" with the cells that were better; those cells have `data-better` and a dashed ring (`Replay.css`).
- The list along the slider has one button per judged move and jumps there. The summary's best move and biggest mistake do the same and put the focus on the slider.
- A rank is a badge with the symbol and always the word next to it; the badges differ by fill and border, not by colour, so they work in all three looks and light and dark. The symbol is `aria-hidden`, the word is what a screen reader gets.
- `Summary.tsx` is the summary; it says when only the clearest moves were judged and gives no accuracy then. `startAtSummary` opens the replay at its end with the summary focused: it is what "Bekijk samenvatting" next to "Kijk terug" does, in a room and on one screen.
- Stories: "Zetten beoordeeld", "Samenvatting", "Samenvatting met drie spelers" and "Zetten beoordelen" in `Replay.stories.tsx`.
- Checked by `shared/game/analysis.test.ts`, `src/replay/Ranks.test.tsx`, `src/replay/analyse.test.ts`, `src/games/GamePage.test.tsx` and `e2e/ranks.spec.ts`.
