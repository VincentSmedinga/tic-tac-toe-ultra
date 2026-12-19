import { useEffect, useRef, useState } from 'react'
import { blastCells, hasCell, helperCells } from '../../shared/game/index.ts'
import type { Cell, GameState, PlayerId } from '../../shared/game/index.ts'
import { useText } from '../i18n/store.ts'
import { arrivalEnd } from '../motion/arrival.ts'
import { GENTLE_MS } from '../motion/play.ts'
import { useMotion } from '../motion/preference.ts'
import { newSeed } from '../motion/random.ts'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import { useShapeNames } from '../shapes/names.ts'
import { boardLines } from './lines.ts'
import { shapeOf } from './players.ts'
import { RemovalLayer } from './RemovalLayer.tsx'
import { surfaceShape } from './surface.ts'
import { useArrival } from './useArrival.ts'
import { useRemoval } from './useRemoval.ts'
import type { BoardAim } from './useTools.ts'

/**
 * Who a side's helper is, for the words of its marks: its name, and whose helper it is (`null` is
 * the person at the screen, "you"). A side without one has none.
 */
export interface Squire {
  readonly name: string
  readonly leader: string | null
}

interface BoardProps {
  game: GameState
  onPlay: (cell: Cell) => void
  /** Set while the eraser or the bomb is held: taps aim it, and place no mark. */
  aim?: BoardAim | undefined
  /** False when it is not for this player to move (online): no cell can be played. */
  interactive?: boolean
  /** The cell played last, marked so it can be found at a glance (the replay). */
  lastMove?: Cell
  /** Cells that would have been better than the move just played, marked (the replay's "Beter was"). */
  better?: readonly Cell[]
  /** False leaves the cells out of the tab order, for a board that is only looked at (a long replay). */
  focusable?: boolean
  /**
   * The helper of a side, if it has one. A helper's marks (`helperCells` of the engine) are drawn
   * smaller and dotted, and a cell says who made it in words: "…, Duitsland, schildknaap van jou".
   */
  squire?: (side: PlayerId) => Squire | undefined
  /** Fixes how the shapes are written (a test, a replay); without it every board has a seed of its own. */
  seed?: number
}

/**
 * The field as a grid of buttons, marked off by lines between the cells (none around it): one tap or
 * key press on an empty cell plays it. A field that is
 * too big for the screen keeps cells that are big enough to tap and is scrolled inside its frame;
 * one that fits fills the room that is left. For the keyboard the board is one stop, as in a grid:
 * Tab goes in and out, the arrow keys, Home and End move over the cells (a field of 19 × 19 would
 * be 361 stops otherwise). A shape that has just been placed is written on the field as with a
 * marker (`useArrival`): the move has counted already, and the writing of an earlier shape carries on
 * while the next one is placed. After a removal the pawns that went are ghosts until the next turn,
 * with the removal played over the cells (`RemovalLayer`). A field with an outline shows only the cells it has, in their places
 * in the box around it, and the keys step over the places without one.
 */
export function Board({
  game,
  onPlay,
  aim,
  interactive = true,
  lastMove,
  better = [],
  focusable = true,
  squire,
  seed,
}: BoardProps) {
  const t = useText()
  const shapes = useShapeNames()
  const { width, height, outline } = game.config
  const grid = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  // The cell the keyboard is on: the one that is a tab stop, and the one the arrow keys start from.
  const [chosen, setActive] = useState(0)
  const exists = (index: number) => hasCell(game.config, index % width, Math.floor(index / width))
  // Until a cell is chosen, and when the field changes under it, the first cell of the field.
  const active = exists(chosen) ? chosen : game.cells.findIndex((_, index) => exists(index))
  // A cell on two lines (a corner, the middle) is marked once: the set holds each cell once.
  const winning = new Set(
    game.status.kind === 'won'
      ? game.status.lines.flat().map(({ x, y }) => `${x.toString()},${y.toString()}`)
      : [],
  )
  // The cells the helpers marked, which the engine knows from the flags of the moves.
  const helped = new Set(helperCells(game).map(({ x, y }) => y * width + x))
  const playing = game.status.kind === 'playing' && interactive
  const lines = boardLines(width, height, outline)
  const [ownSeed] = useState(newSeed)
  const motion = useMotion()
  const arrivals = useArrival(game, seed ?? ownSeed)
  const removal = useRemoval(game, motion)
  // What the last turn removed, seen until the next one: the pawns by their cell, and every cell
  // that was emptied, which for the bomb is all it reached.
  const last = game.moves.at(-1)
  const gone = new Map((game.removed ?? []).map((pawn) => [pawn.y * width + pawn.x, pawn.player]))
  const emptied = new Set(
    last?.kind === 'bomb'
      ? blastCells(game.config, last).map(({ x, y }) => y * width + x)
      : gone.keys(),
  )
  // The win colour waits until the winning shape is written, or it is there before the shape is.
  const lastPlan = last ? arrivals.get(last.y * width + last.x) : undefined
  const winDelay =
    winning.size > 0 && lastPlan && motion !== 'off'
      ? motion === 'gentle'
        ? GENTLE_MS
        : arrivalEnd(lastPlan)
      : undefined

  // Goes to the first cell from (x, y) in the direction (dx, dy), if there is one.
  const moveTo = (x: number, y: number, dx: number, dy: number) => {
    for (; x >= 0 && x < width && y >= 0 && y < height; x += dx, y += dy) {
      if (!hasCell(game.config, x, y)) continue
      const index = y * width + x
      setActive(index)
      grid.current?.querySelector<HTMLElement>(`[data-index="${index.toString()}"]`)?.focus()
      return
    }
  }

  // A field that is scrolled inside its frame starts in the middle, where the first marks go.
  useEffect(() => {
    const element = frame.current
    if (!element) return
    element.scrollLeft = (element.scrollWidth - element.clientWidth) / 2
    element.scrollTop = (element.scrollHeight - element.clientHeight) / 2
  }, [width, height])

  // Not a prop of the element: a grid of buttons has no role that takes key events in JSX, and the
  // keys are for the cell the keyboard is on, so the listener lives next to the cells it moves over.
  useEffect(() => {
    const element = grid.current
    if (!element) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const x = active % width
      const y = Math.floor(active / width)
      // Where each key starts looking, and which way: Home and End come in from the sides.
      const keys: Partial<Record<string, [number, number, number, number]>> = {
        ArrowLeft: [x - 1, y, -1, 0],
        ArrowRight: [x + 1, y, 1, 0],
        ArrowUp: [x, y - 1, 0, -1],
        ArrowDown: [x, y + 1, 0, 1],
        Home: [0, y, 1, 0],
        End: [width - 1, y, -1, 0],
      }
      const target = keys[event.key]
      if (!target) return
      event.preventDefault()
      moveTo(...target)
    }
    element.addEventListener('keydown', onKeyDown)
    return () => {
      element.removeEventListener('keydown', onKeyDown)
    }
  })

  return (
    <div
      ref={frame}
      className="board-frame"
      style={{ '--columns': width, '--rows': height } as React.CSSProperties}
    >
      <div
        ref={grid}
        className="board"
        data-outline={outline}
        style={
          {
            ...(outline === undefined ? {} : { '--surface-shape': surfaceShape(game.config) }),
            // The times of the removal that plays, for the layer and the ghosts under it.
            ...(removal && {
              '--enter': `${removal.plan.enter.toString()}ms`,
              '--act': `${removal.plan.act.toString()}ms`,
              '--leave': `${removal.plan.leave.toString()}ms`,
            }),
          } as React.CSSProperties
        }
        role="group"
        aria-label={t('board.label')}
        aria-describedby="board-hint"
      >
        <span id="board-hint" className="sr-only">
          {t('board.hint')}
        </span>
        {/* The lines between the cells, behind them: a picture, not part of the field. Each line
            comes straight and as a hand draws it; the look shows the one it draws with. */}
        <svg
          className="board-lines"
          viewBox={`0 0 ${width.toString()} ${height.toString()}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          {lines.map(({ axis, after, from, straight, hand, weight }) => (
            <g
              key={`${axis}${after.toString()}-${from.toString()}`}
              className="board-line"
              data-axis={axis}
              data-after={after}
              style={{ '--weight': weight } as React.CSSProperties}
            >
              <path className="board-line-straight" d={straight} />
              <path className="board-line-hand" d={hand} />
            </g>
          ))}
        </svg>
        {game.cells.map((player, index) => {
          const x = index % width
          const y = Math.floor(index / width)
          // A place in the box that is no cell of the field: it only keeps the others in theirs.
          if (!hasCell(game.config, x, y)) {
            return <span key={index} className="board-hole" aria-hidden="true" />
          }
          const open = playing && (aim ? aim.open({ x, y }) : player === null)
          const plan = arrivals.get(index)
          const ghost = player === null ? gone.get(index) : undefined
          const cleared = player === null && emptied.has(index)
          const content =
            player !== null
              ? shapes.name(shapeOf(player))
              : ghost === undefined
                ? t('board.empty')
                : t('board.emptyGone', { shape: shapes.name(shapeOf(ghost)) })
          const made = player !== null && helped.has(index)
          const helper = made ? squire?.(player) : undefined
          const said =
            helper === undefined
              ? t('board.cell', { row: y + 1, column: x + 1, content })
              : helper.leader === null
                ? t('board.cellSquireYours', {
                    row: y + 1,
                    column: x + 1,
                    content,
                    name: helper.name,
                  })
                : t('board.cellSquire', {
                    row: y + 1,
                    column: x + 1,
                    content,
                    name: helper.name,
                    leader: helper.leader,
                  })
          const label = aim?.going({ x, y }) === true ? t('board.going', { cell: said }) : said
          return (
            <button
              key={index}
              type="button"
              className="cell"
              data-index={index}
              aria-label={label}
              data-helper={made || undefined}
              data-emptied={cleared || undefined}
              data-ghost-late={(cleared && removal !== null) || undefined}
              aria-disabled={!open}
              data-tool-mark={aim?.mark({ x, y })}
              tabIndex={focusable && index === active ? 0 : -1}
              data-winning={winning.has(`${x.toString()},${y.toString()}`) || undefined}
              data-last={(lastMove?.x === x && lastMove.y === y) || undefined}
              data-better={better.some((cell) => cell.x === x && cell.y === y) || undefined}
              data-win-late={
                (winDelay !== undefined && winning.has(`${x.toString()},${y.toString()}`)) ||
                undefined
              }
              style={
                winDelay === undefined
                  ? undefined
                  : ({ '--win-delay': `${winDelay.toString()}ms` } as React.CSSProperties)
              }
              onClick={() => {
                setActive(index)
                if (!open) return
                if (aim) aim.pick({ x, y })
                else onPlay({ x, y })
              }}
            >
              {player !== null && (
                <ShapeIcon
                  shape={shapeOf(player)}
                  size="100%"
                  decorative
                  helper={made}
                  arrival={plan && motion !== 'off' ? { plan, mode: motion } : undefined}
                />
              )}
              {ghost !== undefined && (
                <ShapeIcon shape={shapeOf(ghost)} size="100%" decorative ghost />
              )}
            </button>
          )
        })}
        {removal && last && (
          <RemovalLayer
            key={removal.turn}
            game={game}
            at={last}
            pawns={game.removed ?? []}
            plan={removal.plan}
          />
        )}
      </div>
    </div>
  )
}
