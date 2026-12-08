import type { BotCharacter, BotLevel } from '../../shared/game/index.ts'
import { CLASSIC_FIELD, maxPlayers } from '../../shared/room.ts'
import type { FieldSettings } from '../../shared/room.ts'
import { SHAPES } from '../shapes/shapes.ts'
import type { ShapeId } from '../shapes/shapes.ts'

/**
 * The most bots on one screen. More would mostly draw: five bots or more rarely win, even on the
 * biggest field (docs/plan.md, Against the computer; docs/architecture/computer.md).
 */
export const MAX_BOTS = 4

/** One bot in the list of "Tegen een bot": its shape and how it plays. */
export interface BotSeat {
  /** Stays the same while the bot is in the list, whatever is added or removed around it. */
  readonly id: number
  readonly shape: ShapeId
  readonly level: BotLevel
  /** Kept on a field without characters, so that it comes back on a bigger one. */
  readonly character: BotCharacter
}

/** What is chosen for a game against bots. */
export interface BotsChoice {
  readonly field: FieldSettings
  /** You, or the first bot of the list. */
  readonly starts: 'you' | 'bots'
  readonly yours: ShapeId
  /** At least one, in the order they play after you. */
  readonly bots: readonly BotSeat[]
}

export const FIRST_CHOICE: BotsChoice = {
  field: CLASSIC_FIELD,
  starts: 'you',
  yours: 'cross',
  bots: [{ id: 1, shape: 'circle', level: 'medium', character: 'balanced' }],
}

/** The first shape in the order of `SHAPES` that nobody has. */
function firstFree(taken: ReadonlySet<ShapeId>): ShapeId {
  const free = SHAPES.find(({ id }) => !taken.has(id))
  if (free === undefined) throw new RangeError('there is no free shape')
  return free.id
}

/** A bot more at the end, folded: as strong and of the same character as the last one, with a free shape. */
export function addBot(choice: BotsChoice): BotsChoice {
  const last = choice.bots.at(-1) ?? FIRST_CHOICE.bots[0]
  if (last === undefined) return choice
  const taken = new Set([choice.yours, ...choice.bots.map(({ shape }) => shape)])
  const id = Math.max(0, ...choice.bots.map((bot) => bot.id)) + 1
  const added = { id, shape: firstFree(taken), level: last.level, character: last.character }
  return { ...choice, bots: [...choice.bots, added] }
}

/** The list without this bot; the last one always stays. */
export function removeBot(choice: BotsChoice, id: number): BotsChoice {
  if (choice.bots.length <= 1) return choice
  return { ...choice, bots: choice.bots.filter((bot) => bot.id !== id) }
}

/** Another level, character or shape for one bot. */
export function changeBot(
  choice: BotsChoice,
  id: number,
  change: Partial<Pick<BotSeat, 'level' | 'character' | 'shape'>>,
): BotsChoice {
  return {
    ...choice,
    bots: choice.bots.map((bot) => (bot.id === id ? { ...bot, ...change } : bot)),
  }
}

/** Your shape. A bot that had it gives way, to the first shape that nobody has. */
export function takeShape(choice: BotsChoice, yours: ShapeId): BotsChoice {
  const taken = new Set([yours, ...choice.bots.map(({ shape }) => shape)])
  return {
    ...choice,
    yours,
    bots: choice.bots.map((bot) =>
      bot.shape === yours ? { ...bot, shape: firstFree(taken) } : bot,
    ),
  }
}

/** The shapes of the players in turn order: you first and then the bots, or the bots first. */
export function turnOrder({ starts, yours, bots }: BotsChoice): ShapeId[] {
  const theirs = bots.map(({ shape }) => shape)
  return starts === 'you' ? [yours, ...theirs] : [...theirs, yours]
}

/**
 * Whether another bot can come, and if not, why: `bots` when four is the most, `field` when the
 * field takes no more players. `tooMany` when there are more bots than the field takes, which
 * happens when a smaller field is chosen: the game doesn't start then.
 */
export interface BotRoom {
  /** How many more bots can come. */
  readonly more: number
  readonly full: 'bots' | 'field' | null
  /** The most players the field takes, you included. */
  readonly fieldMax: number
  readonly tooMany: boolean
}

export function botRoom({ field, bots }: BotsChoice): BotRoom {
  const fieldMax = maxPlayers(field)
  const tooMany = bots.length + 1 > fieldMax
  const more = Math.max(0, Math.min(MAX_BOTS, fieldMax - 1) - bots.length)
  const full = more > 0 ? null : !tooMany && bots.length >= MAX_BOTS ? 'bots' : 'field'
  return { more, full, fieldMax, tooMany }
}
