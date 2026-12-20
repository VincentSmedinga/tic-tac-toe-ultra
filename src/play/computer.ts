import type { Bot, BotCharacter, BotLevel, GameConfig } from '../../shared/game/index.ts'
import { hasCharacters } from '../../shared/bots.ts'
import type { FieldSettings } from '../../shared/room.ts'
import type { PlainKey, Text } from '../i18n/types.ts'
import type { ShapeId } from '../shapes/shapes.ts'
import type { Thinker } from './think.ts'

/** One bot in a game on this screen: its shape, how it plays, and what it is called. */
export interface BotPlayer {
  readonly shape: ShapeId
  readonly bot: Bot
  /** "Bot", or "Bot 2" when there are more. */
  readonly name: string
  /** The line under the field that says who you play: "Bot 2: Moeilijk, Aanvaller". */
  readonly label: string
  /** How it plays, without its name: "Moeilijk · Wildebras", for the group of its side. */
  readonly detail?: string
  /**
   * True for a side's helper (a schildknaap of a world's battle): it plays that side's shape, in
   * the turns the engine gives the helper (`mover`), so a side has at most one bot of each kind.
   */
  readonly helper?: true
}

/** The bot at a seat: a side's leader, or its helper. A seat without one is the person's. */
export function botAt(
  bots: Bots | undefined,
  side: string,
  helper: boolean,
): BotPlayer | undefined {
  return bots?.players.find((bot) => bot.shape === side && (bot.helper === true) === helper)
}

/**
 * How long a bot waits at least before its move is on the board, in milliseconds: `afterBot` when
 * the move before was another bot's.
 */
export type BotPause = (config: GameConfig, afterBot: boolean) => number

/** The bots of a game on this screen, where they think, and how long they wait. */
export interface Bots {
  readonly players: readonly BotPlayer[]
  readonly think: Thinker
  readonly pause: BotPause
}

export const LEVEL_NAMES: Readonly<Record<BotLevel, PlainKey>> = {
  easy: 'computer.level.easy',
  medium: 'computer.level.medium',
  hard: 'computer.level.hard',
}

export const CHARACTER_NAMES: Readonly<Record<BotCharacter, PlainKey>> = {
  balanced: 'computer.character.balanced',
  defender: 'computer.character.defender',
  attacker: 'computer.character.attacker',
  wild: 'computer.character.wild',
  builder: 'computer.character.builder',
}

/** What a bot is called: "Bot" when it is the only one, else "Bot 1", "Bot 2" … in list order. */
export function botName(t: Text, index: number, count: number): string {
  return count === 1 ? t('player.bot') : t('player.botNumbered', { number: index + 1 })
}

/** "Bot 2: Moeilijk, Aanvaller", or without the character where there is none to choose. */
export function opponentLabel(t: Text, name: string, bot: Bot, field: FieldSettings): string {
  const level = t(LEVEL_NAMES[bot.level])
  return hasCharacters(field)
    ? t('computer.opponent', { name, level, character: t(CHARACTER_NAMES[bot.character]) })
    : t('computer.opponentLevel', { name, level })
}
