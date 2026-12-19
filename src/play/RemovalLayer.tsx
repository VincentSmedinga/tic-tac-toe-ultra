import type { Cell, GameState, Pawn } from '../../shared/game/index.ts'
import type { RemovalPlan } from '../motion/removal.ts'
import { ShapeIcon } from '../shapes/ShapeIcon.tsx'
import { shapeOf } from './players.ts'
import { ToolIcon } from './ToolIcon.tsx'
import './Removal.css'

/**
 * What is seen while pawns go: a layer over the cells, which have changed already, so the game
 * goes on meanwhile. A cell that gets a mark again shows nothing of the removal any more.
 */
export function RemovalLayer({
  game,
  at,
  pawns,
  plan,
}: {
  game: GameState
  /** The cell the tool was used on. */
  at: Cell
  pawns: readonly Pawn[]
  plan: RemovalPlan
}) {
  const { width, height } = game.config
  const free = ({ x, y }: Cell) => game.cells[y * width + x] === null
  // A box of `span` cells each way, centred on a cell, in the units of the board.
  const place = ({ x, y }: Cell, span = 1) => ({
    left: `${(((x - (span - 1) / 2) / width) * 100).toString()}%`,
    top: `${(((y - (span - 1) / 2) / height) * 100).toString()}%`,
    width: `${((span / width) * 100).toString()}%`,
    height: `${((span / height) * 100).toString()}%`,
  })

  return (
    <div className="removal" data-variant={plan.variant} aria-hidden="true">
      {pawns.filter(free).map((pawn) => (
        <span
          key={`${pawn.x.toString()},${pawn.y.toString()}`}
          className="removal-piece removal-pawn"
          style={
            {
              ...place(pawn),
              '--away-x': Math.sign(pawn.x - at.x),
              '--away-y': Math.sign(pawn.y - at.y),
            } as React.CSSProperties
          }
        >
          <ShapeIcon shape={shapeOf(pawn.player)} size="100%" decorative />
        </span>
      ))}
      {plan.variant === 'bomb' && free(at) && (
        <>
          <svg className="removal-piece removal-ring" style={place(at, 3)} viewBox="0 0 150 150">
            <circle cx={75} cy={75} r={36} />
          </svg>
          <span className="removal-piece removal-tool" style={place(at)}>
            <ToolIcon tool="bomb" />
          </span>
        </>
      )}
      {plan.variant === 'erase' && free(at) && (
        <span className="removal-piece removal-tool" style={place(at)}>
          <ToolIcon tool="erase" />
        </span>
      )}
    </div>
  )
}
