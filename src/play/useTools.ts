import { useEffect, useState } from 'react'
import { blastCells, hasCell, removedBy, toolsLeft } from '../../shared/game/index.ts'
import type { Cell, GameState, Pawn, PlayerId, Tool } from '../../shared/game/index.ts'

/** How the board marks a cell while a tool is held (Game.css, `data-tool-mark`). */
export type ToolMark = 'ring' | 'target' | 'blast'

/** What the board does while a tool is held: only pawns that can be aimed at can be tapped. */
export interface BoardAim {
  readonly open: (cell: Cell) => boolean
  readonly pick: (cell: Cell) => void
  readonly mark: (cell: Cell) => ToolMark | undefined
  /** Whether the pawn on this cell goes when the tool is used. */
  readonly going: (cell: Cell) => boolean
}

export interface Tools {
  /** Whose tools can be used on this screen now; null when nobody's can. */
  readonly player: PlayerId | null
  /** The tool that is picked up. */
  readonly held: Tool | null
  /** The pawns the aimed tool takes; none until a pawn is aimed at. */
  readonly aimed: readonly Pawn[]
  /** Whether there is a pawn to aim this tool at. */
  readonly usable: (tool: Tool) => boolean
  /** Picks a tool up, or puts it down when it is the one held. */
  readonly toggle: (tool: Tool) => void
  readonly cancel: () => void
  readonly confirm: () => void
  readonly board: BoardAim | undefined
}

interface Held {
  tool: Tool
  at: Cell | null
  /** The turn it was picked up in: a turn that passes puts it down. */
  turn: number
  player: PlayerId
}

/** The board is one tab stop; this is the cell the arrow keys start from. */
function focusBoard(): void {
  document.querySelector<HTMLElement>('.board [tabindex="0"]')?.focus({ preventScroll: true })
}

/**
 * Picking up, aiming and using the eraser or the bomb: aim first, then a button of its own that
 * confirms, since a mis-tap can't be undone (docs/plan.md, Bom en gum). Which pawns go is the
 * engine's to say. `player` is whose tools this screen may use now: null when it is not their turn,
 * the connection is lost or the game is over, which also puts a held tool down.
 */
export function useTools(
  game: GameState,
  player: PlayerId | null,
  play: (move: Cell & { kind: Tool }) => void,
): Tools {
  const [state, setState] = useState<Held | null>(null)
  const turn = game.moves.length
  const held = state?.player === player && state.turn === turn ? state : null
  // Forgotten, so that it is not picked up again when the same turn comes back.
  if (state && !held) setState(null)

  const holding = held !== null
  // Escape puts the tool down first: the play mode only hears the next one.
  useEffect(() => {
    if (!holding) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      // The buttons below the board go, and whatever has the focus there with them.
      if (document.activeElement?.closest('.tool-actions')) focusBoard()
      setState(null)
    }
    // In the browser's real full screen Escape is the browser's and no key reaches the page: it
    // ends the full screen. That puts the tool down too, and the play mode stays.
    const onFullscreenChange = (event: Event) => {
      if (document.fullscreenElement) return
      event.stopPropagation()
      setState(null)
    }
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('fullscreenchange', onFullscreenChange, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('fullscreenchange', onFullscreenChange, true)
    }
  }, [holding])

  const removes = (tool: Tool, at: Cell) =>
    player === null ? [] : removedBy(game, tool, at, player)
  const usable = (tool: Tool) =>
    game.cells.some(
      (_, index) =>
        removes(tool, {
          x: index % game.config.width,
          y: Math.floor(index / game.config.width),
        }).length > 0,
    )
  const aimed = held?.at ? removes(held.tool, held.at) : []
  const same = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y

  const board: BoardAim | undefined = held
    ? {
        open: (cell) => removes(held.tool, cell).length > 0,
        pick: (cell) => {
          setState({ ...held, at: cell })
        },
        mark: (cell) => {
          const { at, tool } = held
          if (!at) {
            return tool === 'erase' && removes(tool, cell).length > 0 ? 'ring' : undefined
          }
          if (tool === 'erase') return same(at, cell) ? 'blast' : undefined
          if (same(at, cell)) return 'target'
          return hasCell(game.config, cell.x, cell.y) &&
            blastCells(game.config, at).some((reached) => same(reached, cell))
            ? 'blast'
            : undefined
        },
        going: (cell) => aimed.some((pawn) => same(pawn, cell)),
      }
    : undefined

  return {
    player,
    held: held?.tool ?? null,
    aimed,
    usable,
    toggle: (tool) => {
      if (held?.tool === tool) {
        setState(null)
        return
      }
      if (player === null || !toolsLeft(game, player).includes(tool) || !usable(tool)) return
      setState({ tool, at: null, turn, player })
      focusBoard()
    },
    cancel: () => {
      focusBoard()
      setState(null)
    },
    confirm: () => {
      if (held?.at == null || aimed.length === 0) return
      focusBoard()
      setState(null)
      play({ ...held.at, kind: held.tool })
    },
    board,
  }
}
