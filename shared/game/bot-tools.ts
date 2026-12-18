/**
 * Where the computer player can use its eraser or its bomb (`GameConfig.tools`): only to defend,
 * by taking marks out of lines that are one short of winning. What a tool takes off the field is
 * asked of the engine (`removedBy`); this is taste, not a rule.
 */
import { ownerOf } from './bot-value.ts'
import type { Windows } from './bot-value.ts'
import type { Cell, GameState, PlayerId } from './game.ts'
import { blastCells, removedBy, toolsLeft } from './tools.ts'
import type { Tool } from './tools.ts'
import { cellAt } from './tactics.ts'

/** A tool move that takes a mark out of at least one line that is about to win. */
export interface Removal extends Cell {
  readonly kind: Tool
  /** Whether afterwards nobody else has a cell left to win on. */
  readonly safe: boolean
  /** The marks of others it takes, less those of the player's own. */
  readonly gain: number
}

/**
 * The tool moves of `player` against the lines of others that are one short of winning: the
 * eraser's first, then the bomb's. None when there is no such line, or no tool left.
 */
export function removalsAgainst(state: GameState, windows: Windows, player: PlayerId): Removal[] {
  const { config } = state
  const { width, winLength } = config

  const threatens = (cells: GameState['cells'], window: readonly number[]): boolean => {
    const line = ownerOf(cells, window)
    return line?.owner != null && line.owner !== player && line.marks === winLength - 1
  }
  const threats = windows.all.filter((window) => threatens(state.cells, window))
  if (threats.length === 0) return []
  // For every mark in such a line, which of the lines it is in.
  const holding = new Map<number, number[]>()
  for (const [line, window] of threats.entries()) {
    for (const index of window) {
      if (state.cells[index] === null) continue
      const found = holding.get(index)
      if (found === undefined) holding.set(index, [line])
      else found.push(line)
    }
  }
  const marked = [...holding.keys()]

  /** Taking a mark away can also open a line of somebody else that it was shutting. */
  const opens = (gone: readonly number[]): boolean => {
    const after = [...state.cells]
    for (const index of gone) after[index] = null
    return gone.some((index) =>
      (windows.through[index] ?? []).some((window) => threatens(after, window)),
    )
  }

  return toolsLeft(state, player).flatMap((tool) => {
    // The eraser aims at a mark in such a line; the bomb may also aim next to one.
    const targets = marked.flatMap((index) => {
      const cell = cellAt(width, index)
      return tool === 'erase' ? [cell] : blastCells(config, cell)
    })
    const aimed = new Map(targets.map((cell) => [cell.y * width + cell.x, cell]))

    return [...aimed.values()].flatMap((at): Removal[] => {
      const removed = removedBy(state, tool, at, player)
      const gone = removed.map(({ x, y }) => y * width + x)
      const broken = new Set(gone.flatMap((index) => holding.get(index) ?? []))
      if (broken.size === 0) return []
      const safe = broken.size === threats.length && !opens(gone)
      const own = removed.filter((pawn) => pawn.player === player).length
      return [{ x: at.x, y: at.y, kind: tool, safe, gain: removed.length - 2 * own }]
    })
  })
}
