/**
 * The eraser and the bomb, for a game played with tools (`GameConfig.tools`): every player has one
 * of each per game, and using one is their turn. What a tool takes off the field and what a player
 * still has both follow from the position and the moves; neither is ever stored.
 */
import type { Cell, GameConfig, GameState, PlayerId } from './game.ts'
import { hasCell } from './outline.ts'

export const TOOLS = ['erase', 'bomb'] as const
export type Tool = (typeof TOOLS)[number]

/** A mark that a tool takes off the field: its cell and the side it belonged to. */
export interface Pawn extends Cell {
  readonly player: PlayerId
}

/** The aimed cell and the cells directly above, right of, below and left of it. */
const BLAST = [
  [0, 0],
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const

/** The tools `player` can still use in this game: none in a game without tools. */
export function toolsLeft(state: GameState, player: PlayerId): Tool[] {
  if (state.config.tools !== true) return []
  return TOOLS.filter(
    (tool) => !state.moves.some((move) => move.player === player && move.kind === tool),
  )
}

/** Whether any player of a game with tools still has one. */
export function anyToolsLeft(state: GameState): boolean {
  if (state.config.tools !== true) return false
  const used = state.moves.filter((move) => move.kind !== undefined).length
  return used < state.config.players.length * TOOLS.length
}

/**
 * The cells a bomb at `at` reaches, empty or not: `at` first, then up, right, down and left. Cells
 * off the field or outside its outline are left out.
 */
export function blastCells(config: GameConfig, at: Cell): Cell[] {
  return BLAST.map(([dx, dy]) => ({ x: at.x + dx, y: at.y + dy })).filter(({ x, y }) =>
    hasCell(config, x, y),
  )
}

/**
 * The pawns that `player` would take off the field with `tool` aimed at `at`; none when that target
 * is not allowed. The eraser takes one pawn of another side. The bomb is aimed at a pawn of any
 * side and empties every cell it reaches, the player's own included. A look at the position: the
 * turn and whether the player still has the tool are not checked (`applyMove` does).
 */
export function removedBy(state: GameState, tool: Tool, at: Cell, player: PlayerId): Pawn[] {
  const { config, cells } = state
  const pawn = ({ x, y }: Cell): Pawn | null => {
    const owner = hasCell(config, x, y) ? (cells[y * config.width + x] ?? null) : null
    return owner === null ? null : { x, y, player: owner }
  }
  const target = pawn(at)
  if (target === null) return []
  if (tool === 'erase') return target.player === player ? [] : [target]
  return blastCells(config, at).flatMap((cell) => pawn(cell) ?? [])
}
