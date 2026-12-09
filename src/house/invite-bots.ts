import { FIRST_BOT, firstFreeShape } from '../../shared/bots.ts'
import type { BotSeat } from '../play/bots.ts'
import type { ShapeId } from '../shapes/shapes.ts'

/**
 * The bots of a game started from a house (#139): as many as `MAX_BOTS`, each with a shape that
 * nobody in the house has. The form keeps them while it is open.
 */
export type HouseBots = readonly BotSeat[]

/**
 * A bot more at the end, as strong and of the same character as the last one (Gemiddeld and Gewoon
 * for the first), with the first shape nobody in the house (`held`) or among the bots has.
 */
export function addHouseBot(bots: HouseBots, held: ReadonlySet<ShapeId>): HouseBots {
  const last = bots.at(-1) ?? FIRST_BOT
  const taken = new Set([...held, ...bots.map(({ shape }) => shape)])
  const id = Math.max(0, ...bots.map((bot) => bot.id)) + 1
  const { level, character } = last
  return [...bots, { id, shape: firstFreeShape(taken), level, character }]
}

/**
 * The bots with a shape of their own: a bot whose shape somebody in the house took meanwhile gets
 * the first one that nobody has, as the house does when it makes the room.
 */
export function withFreeShapes(bots: HouseBots, held: ReadonlySet<ShapeId>): HouseBots {
  if (!bots.some(({ shape }) => held.has(shape))) return bots
  const taken = new Set(held)
  return bots.map((bot, index) => {
    const later = bots.slice(index + 1).map(({ shape }) => shape)
    const shape = taken.has(bot.shape) ? firstFreeShape(new Set([...taken, ...later])) : bot.shape
    taken.add(shape)
    return shape === bot.shape ? bot : { ...bot, shape }
  })
}

/**
 * Why no bot can come: `bots` at four, `twelve` when twelve play (the most of a room), `field` when
 * the field takes no more; null when one can.
 */
export type BotsFull = 'bots' | 'twelve' | 'field' | null
