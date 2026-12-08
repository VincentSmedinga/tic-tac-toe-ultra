import type { Bot, BotCharacter, BotLevel, GameConfig } from '../../shared/game/index.ts'
import { cellCount } from '../../shared/game/index.ts'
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
}

/**
 * Whether the characters can be told apart on this field. On nine cells they can't: a game is over
 * before anybody's taste shows, so there is no choice there (docs/plan.md, Against the computer).
 */
export function hasCharacters(field: FieldSettings): boolean {
  return cellCount(field) > 9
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

/**
 * The pause before a move of the computer: long enough to see your own shape being written and to
 * see the answer come, shorter on a small field, and never twice quite the same.
 */
export function thinkingPause(config: GameConfig, chance: number = Math.random()): number {
  const base = cellCount(config) <= 9 ? 600 : 900
  return base + Math.round(chance * 400)
}

/**
 * The pause of a bot: the first one after you waits `thinkingPause`, every bot after another bot
 * 0.5 to 0.7 seconds, so that four bots take about 3.4 seconds at most instead of 5.2, and each
 * move is still seen (docs/plan.md, Against the computer).
 */
export function botPause(
  config: GameConfig,
  afterBot: boolean,
  chance: number = Math.random(),
): number {
  return afterBot ? 500 + Math.round(chance * 200) : thinkingPause(config, chance)
}
