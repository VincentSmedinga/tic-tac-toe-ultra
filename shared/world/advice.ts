/**
 * The advice: which country a player had best attack next (#274). Pure, and it depends on the world
 * and the player only, never on the bots' characters, the player's shape or earlier games;
 * `docs/architecture/world.md`, The advice, has the rules and their reasons.
 */
import type { BotLevel } from '../game/index.ts'
import { areNeighbours, checkAttack, defenderOf, helpersOf, playedMap } from './rules.ts'
import type { CountryCode, World, WorldMap } from './rules.ts'

/** The advice for one player: how sure the win is, and which country opens the most. */
export type Advice =
  /**
   * `easy`: a sure win; `medium`: a draw is likely and a win possible. `opens` is the weighted sum
   * that picks the country; `count` is how many countries the conquest opens, for the screen to say.
   */
  | {
      readonly level: 'easy' | 'medium'
      readonly country: CountryCode
      readonly opens: number
      readonly count: number
    }
  /** Every country the player can attack is hard: no good choice yet. */
  | { readonly level: 'hard'; readonly country: null; readonly opens: 0; readonly count: 0 }

const RANK: Record<BotLevel, number> = { easy: 0, medium: 1, hard: 2 }

/** What opening a neighbour of that level is worth. */
const OPENS: Record<BotLevel, number> = { easy: 2, medium: 1, hard: 0 }

/**
 * The advice for a player, or null when there is nothing to advise: the player can attack no bot
 * country now (they are out, the world is over, or every country they border is held by a player,
 * busy or locked). It takes what `checkAttack` takes and never names a country it would refuse.
 */
export function adviseAttack(
  world: World,
  rawMap: WorldMap,
  playerId: string,
  present: ReadonlySet<string>,
): Advice | null {
  const map = playedMap(world, rawMap)
  const held = (code: CountryCode) => {
    const owner = world.owners[code]
    return owner?.kind === 'player' && owner.id === playerId
  }
  const mine = Object.keys(world.owners).filter(held)

  /** The level a bot country's defence plays at: its own, or its squire's when that is higher. */
  const effective = (code: CountryCode): BotLevel | null => {
    const owner = world.owners[code]
    if (owner?.kind !== 'bot') return null
    const defender = defenderOf(world, map, code)
    if (defender?.kind !== 'bot') return null
    const helper = helpersOf(world, map, code).defender
    const helperLevel = helper === null ? undefined : map.find((c) => c.code === helper)?.level
    return helperLevel !== undefined && RANK[helperLevel] > RANK[defender.level]
      ? helperLevel
      : defender.level
  }

  const candidates: { code: CountryCode; level: BotLevel }[] = []
  for (const { code } of map) {
    const level = effective(code)
    if (level === null || !checkAttack(world, map, playerId, code, present).ok) continue
    candidates.push({ code, level })
  }
  if (candidates.length === 0) return null

  const lowest = Math.min(...candidates.map(({ level }) => RANK[level]))
  const best = candidates.filter(({ level }) => RANK[level] === lowest)
  const level = best[0]?.level
  if (level === undefined) return null
  if (level === 'hard') return { level, country: null, opens: 0, count: 0 }

  // What a conquest opens: neighbours the player can't attack yet that a bot country holds.
  const attackable = new Set(candidates.map(({ code }) => code))
  const opened = (code: CountryCode) =>
    map.reduce(
      (sum, other) => {
        if (
          !areNeighbours(map, code, other.code) ||
          held(other.code) ||
          attackable.has(other.code)
        ) {
          return sum
        }
        if (mine.some((own) => areNeighbours(map, own, other.code))) return sum
        const there = effective(other.code)
        return there === null ? sum : { opens: sum.opens + OPENS[there], count: sum.count + 1 }
      },
      { opens: 0, count: 0 },
    )

  let advised: { code: CountryCode; opens: number; count: number } | undefined
  for (const { code } of best) {
    const { opens, count } = opened(code)
    if (
      advised === undefined ||
      opens > advised.opens ||
      (opens === advised.opens && code < advised.code)
    ) {
      advised = { code, opens, count }
    }
  }
  return advised === undefined
    ? null
    : { level, country: advised.code, opens: advised.opens, count: advised.count }
}
