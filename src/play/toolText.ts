import type { GameState, PlayerId } from '../../shared/game/index.ts'
import type { Text } from '../i18n/types.ts'
import type { ShapeNames } from '../shapes/names.ts'
import { shapeOf } from './players.ts'
import type { Tools } from './useTools.ts'

/** Who the players of a game are called, for the words about the eraser and the bomb. */
export interface ToolNames {
  readonly shapes: ShapeNames
  readonly nameOf: (player: PlayerId) => string
  /** Set against bots: the player who is called "you" at this screen. */
  readonly you?: PlayerId | undefined
}

/** What the status line says while a tool is held; null when none is. */
export function toolStatus(
  t: Text,
  { nameOf }: ToolNames,
  { held, aimed, player }: Tools,
): string | null {
  if (held === null) return null
  const [first] = aimed
  if (!first) return t(held === 'bomb' ? 'tools.askBomb' : 'tools.askErase')
  if (held === 'erase') return t('tools.aimErase', { name: nameOf(first.player) })
  const mine = aimed.filter((pawn) => pawn.player === player).length
  return mine === 0
    ? t('tools.aimBomb', { count: aimed.length })
    : t('tools.aimBombYours', { count: aimed.length, mine })
}

/**
 * The status line after a turn with a tool: "Na de bom: Ties is aan de beurt". `whose` says whose
 * turn it is now, from the point of view of the reader. Null when the last move was a mark.
 */
export function afterTool(
  t: Text,
  game: GameState,
  whose: 'turn' | 'yours' | 'thinking',
  name: string,
): string | null {
  const kind = game.moves.at(-1)?.kind
  if (kind === undefined || game.status.kind !== 'playing') return null
  if (whose === 'yours') {
    return t(kind === 'bomb' ? 'tools.afterBombYours' : 'tools.afterEraseYours')
  }
  if (whose === 'thinking') {
    return t(kind === 'bomb' ? 'tools.afterBombThinking' : 'tools.afterEraseThinking', { name })
  }
  return t(kind === 'bomb' ? 'tools.afterBomb' : 'tools.afterErase', { name })
}

/**
 * What the last move did with a tool, in full, naming every pawn that went with its row and column:
 * for who can't see the board. Null when the last move was a mark.
 */
export function toolSaid(t: Text, game: GameState, names: ToolNames): string | null {
  const last = game.moves.at(-1)
  if (last?.kind === undefined) return null
  const pawns = (game.removed ?? [])
    .map(({ x, y, player }) => {
      const at = { row: y + 1, column: x + 1 }
      const shape = names.shapes.name(shapeOf(player))
      if (player === names.you) return t('tools.pawnYours', { shape, ...at })
      const name = names.nameOf(player)
      // A player without a typed name is called by their shape, which is said already.
      return name === names.shapes.title(shapeOf(player))
        ? t('tools.pawnShape', { shape, ...at })
        : t('tools.pawn', { shape, name, ...at })
    })
    .join('; ')
  const at = { row: last.y + 1, column: last.x + 1, pawns }
  // Against bots "you" takes a sentence of its own, since the verb changes with it.
  if (last.player === names.you) {
    return last.kind === 'erase'
      ? t('tools.saidEraseYours', { pawns })
      : t('tools.saidBombYours', at)
  }
  const name = names.nameOf(last.player)
  return last.kind === 'erase'
    ? t('tools.saidErase', { name, pawns })
    : t('tools.saidBomb', { name, ...at })
}
