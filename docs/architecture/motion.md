# Motion

Read this before adding or changing any animation.
The decisions are in [docs/plan.md](../plan.md), Animations; the ideas are issue #31.

## Rules for any animation

- Only transforms, opacity and SVG strokes. Never anything that changes the size of a cell or moves the board.
- The game state never waits for an animation: a move counts at once.
- Earlier shapes keep being written while the next is placed, so a fast replay shows nothing cut off.
- A rematch, or a shape that is taken off the field, stops its animation.
- The finished shape is the element's own style. The animation only hides what isn't there yet, so cancelling it leaves the whole shape.
- Nothing flashes more than three times a second.
- No animation library: the Web Animations API is enough.
- The status line and screen readers are not touched.
- A helper's mark (a squire's, dotted and 84 % of the size, see [board.md](board.md)) is written with the same plan as any mark, through its mask of dots; only strokes are animated and the dots stand still.
- A new animation gets its variants in `arrival.ts` (or a file next to it), a test of the picker, and a story.

## How a shape is written (`src/motion/`)

- `arrival.ts` is pure: a function of (seed, number of the move, lengths of the strokes from `shapes/length.ts`) into an `ArrivalPlan`.
- A variant is never the one of the move before; the plan has the order, direction, delay and duration of every stroke.
- Every shape takes the same time, `MIN_ARRIVAL_MS` to `MAX_ARRIVAL_MS` (0.8 to 1 second), shared out over its strokes by length, so one speed holds for all.
- The time is that of the whole shape: a short stroke that begins while a long one is still going (the dot of the noon after its bowl) can end first, so the speed is worked out from the stroke that ends last (`arrivalPlan`, tested with a bowl and a dot).
- Every shape is animated the same way, from its paths alone: a new shape needs no animation of its own, and `shapes.test.tsx` checks that every shape's strokes are all written.
- The circle, the oval and the diamond are one line, written with the clock or against it; the square goes round from any of its sides either way. `isRing` in `shapes/closure.ts` says which shapes are rings.
- `random.ts` is a seedable generator (`createRandom`, `seedFrom`).
- `play.ts` plays a plan on a shape's SVG and returns what cancels it.
- `preference.ts` is the Animaties switch (Aan or Uit on the settings page, per device) on top of `prefers-reduced-motion`. `useMotion` gives full, gentle (only a fade) or off.
- `Board` asks `useArrival` (`play/useArrival.ts`) which shapes arrived since it was first shown, one new shape at a time.
- A board first shown with moves, or a jump over several moves, writes nothing.
- Each arrived `ShapeIcon` gets `arrival`, which sets `data-arrival` to the variant and plays it before the first paint.
- `seed` fixes the plan (tests, later the replay); otherwise a board has a seed of its own.

## A removal (the eraser and the bomb)

- `removal.ts` picks: `bomb` or `erase` with full motion, `fade` with less motion or the animations off (a removal is something that happened, so it still fades), with the milliseconds of its three stretches (`removal.test.ts`).
- `play/RemovalLayer.tsx` draws it in a layer over the cells and `Removal.css` moves it, with transforms, opacity and strokes only (`Removal.test.tsx`).
- The layer never takes a tap, and cuts off at the field so that the frame gets no scroll bars.
- The cells have changed before it starts: the ghosts and dashed edges under it only fade in at its end.
- It plays only for a turn with a tool added to a board already shown (`play/useRemoval.ts`); the next turn ends it.
- A removal writes no shape, and neither does stepping back over one (`useArrival`).

## The map of the world (`src/world/`)

- Panning and zooming the world's map only change a CSS transform while a gesture goes on; when it ends the view moves into the SVG's `viewBox` (see [world.md](world.md), Pan and zoom). Following a finger is direct manipulation, not an animation.
- The + and − buttons and "Naar jouw landen" animate that transform for about 200 ms with the Web Animations API (`ZOOM_MS` in `useMapView.ts`); with less motion, or the Animaties switch off, the map jumps.
- No inertia, and a conquered country only changes colour.
