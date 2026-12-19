# The board

Read this before changing `Board`, the cells or the field's styling.
The decision and its reasons are in [docs/plan.md](../plan.md), Decisions, "The board is a grid of lines" and "A field that doesn't fit the screen".

- The board is a grid of lines, not of boxes: cells have no border, radius or gap and touch each other.
- Never put a gap or a border on `.cell`. `Board.test.tsx` and `src/styles/board-lines.test.ts` read the CSS for it.
- The lines between the cells (none around a rectangle) are one decorative SVG behind the cells. `lines.ts` makes them, in units of a cell.
- A field with an outline also has a line round its edge, along every side of every cell, or the edge cells hardly show (`Board.test.tsx`).
- A place in the box without a cell is an empty `.board-hole`, so that every cell keeps its place in the grid; the arrow keys, Home and End step over it.
- The surface of an outline is cut to its form (`surface.ts`), which takes one piece without holes and no cells that touch by a corner only (`surface.test.ts`).
- Every line is in the SVG twice, straight and by hand, with a weight and the same wobble every time.
- A look sets `--board-max`, `--line-width`, `--line-color` and `--cell-radius` and shows `.board-line-straight` or `.board-line-hand`.
- Getekend draws by hand in ink, Speels thick and round in the edge's colour (the line token in dark), Rustig thin and straight.
- A cell is marked on `.cell::before`, a patch a little smaller than the cell that keeps away from the lines: the hover tint, `data-last` (tint and ring), `data-winning` (orange-yellow).
- The focus ring is inside the patch too, never a border.
- While the eraser or the bomb is held, `.cell::after` draws what can be taken or goes (`data-tool-mark`: a ring, hatching, a heavy ring), so it takes no room either.
- The field is a see-through `--page` surface (`--board-surface`, 62 %, with a blur of what is behind it, drawn by `.board::before`), so the theme shows through and the shapes keep their contrast over a wallpaper.
- `Board` is a frame (`.board-frame`) with the grid in it. The frame scrolls what doesn't fit; `--columns`, `--rows` and `--cell-min` size it in `Game.css`.
- A cell is never smaller than `--cell-min` (2.75 rem, a finger).
- The grid is one tab stop with arrow-key navigation (Home and End too).
- The page itself never scrolls sideways.
- The winning cells fade in after the winning shape is written (`data-win-late`), see [motion.md](motion.md).
- The full screen layout of the board is in [play-mode.md](play-mode.md).

## After a removal

- Until the next turn each removed pawn is a ghost (`ShapeIcon`'s `ghost`: dashed, thinner, a little smaller, in its own colour) and each emptied cell has a dashed edge (`data-emptied`), from `GameState.removed`, also on a board opened on such a position.
- For the bomb every cell it reached counts as emptied, also one that had no pawn; only a cell that lost a pawn is named for it ("leeg, net weg: kruis").
- The dashed edge is an `outline` on the cell's `::before`, never a border.

## A helper's marks

- A side's helper (a schildknaap, see [game-engine.md](game-engine.md)) marks in its side's shape and colour: the board reads the cells from the engine (`helperCells(game)`) and draws them with `ShapeIcon`'s `helper`, 84 % of the size and through a mask of dots (`HELPER_SCALE`).
- The colour is the side's own token, so the contrast `palette.test.ts` checks for the shape holds for its helper's marks in all three looks and both schemes; no colour is added.
- The mask lives in the icon's own SVG (one `useId` per mark), so the strokes are the shape's own and are written in like any (`motion.md`).
- The board takes `squire(side)`, the name of a side's helper and whose it is (`null` is you), only for the words: a cell made by a helper says "Rij 2, kolom 2: kruis, Duitsland, schildknaap van jou" (`board.cellSquire`, `board.cellSquireYours`), a leader's cell says what it did before, and `data-helper` is on the cell.
- Without `squire` the helper's marks are still dotted, since the flag of the move says enough; the replay builds its board the same way (`Board.test.tsx`).
- `.cell` still has no gap or border; the dots are part of the icon.
