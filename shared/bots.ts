import { cellCount } from './game/index.ts'
import type { Bot } from './game/index.ts'
import { SHAPE_IDS } from './shapes.ts'
import type { ShapeId } from './shapes.ts'

/**
 * What the screen against bots and a room both know about bots: how many there may be, which shape
 * a new one gets, how it plays on a small field, and how long it waits before its move.
 */

/**
 * The most bots in a game, on one screen and in a room. More would mostly draw: five bots or more
 * rarely win, even on the biggest field (docs/plan.md, Against the computer).
 */
export const MAX_BOTS = 4

/** The first bot of a game: as strong as most people, and even-handed. */
export const FIRST_BOT: Bot = { level: 'medium', character: 'balanced' }

/** A field, or a game's config: how many cells it has is all that matters here. */
type Sized = Parameters<typeof cellCount>[0]

/**
 * Whether the characters can be told apart on this field. On nine cells they can't: a game is over
 * before anybody's taste shows, so there is no choice there (docs/plan.md, Against the computer).
 */
export function hasCharacters(field: Sized): boolean {
  return cellCount(field) > 9
}

/** How a bot plays on this field: an even-handed one where there is no choice of character. */
export function playedAs(bot: Bot, field: Sized): Bot {
  return hasCharacters(field) ? bot : { level: bot.level, character: 'balanced' }
}

/** The first shape in the order of `SHAPE_IDS` that nobody has. */
export function firstFreeShape(taken: ReadonlySet<ShapeId>): ShapeId {
  const free = SHAPE_IDS.find((id) => !taken.has(id))
  if (free === undefined) throw new RangeError('there is no free shape')
  return free
}

/**
 * The pause before a move of the computer: long enough to see your own shape being written and to
 * see the answer come, shorter on a small field, and never twice quite the same.
 */
export function thinkingPause(field: Sized, chance: number = Math.random()): number {
  const base = cellCount(field) <= 9 ? 600 : 900
  return base + Math.round(chance * 400)
}

/**
 * The pause of a bot, in milliseconds: the first one after a person waits `thinkingPause`, every
 * bot after another bot 0.5 to 0.7 seconds, so that four bots take about 3.4 seconds at most instead
 * of 5.2, and each move is still seen (docs/plan.md, Against the computer).
 */
export function botPause(field: Sized, afterBot: boolean, chance: number = Math.random()): number {
  return afterBot ? 500 + Math.round(chance * 200) : thinkingPause(field, chance)
}
