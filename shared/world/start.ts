/**
 * How hard a country is to begin in (issue #213): the cheapest way to win your first four
 * countries from it, each one bordering the countries you hold by then, over land or sea. It looks
 * only at a map and its levels: not at squires, other players or the bots' characters, and not at
 * how a world is going. docs/architecture/world.md.
 */
import type { BotLevel } from '../game/index.ts'
import type { CountryCode, WorldMap, WorldCountry } from './rules.ts'

/** How hard a country is to begin in. Not a bot's strength: you play your own country yourself. */
export type StartDifficulty = 'easy' | 'medium' | 'hard'

/** How many countries are counted from the start. */
const WINS = 4

/** What winning a country costs, by the level of its bot. */
const COST: Readonly<Record<BotLevel, number>> = { easy: 0, medium: 1, hard: 3 }

/**
 * The lowest total cost of any four countries that can be won one after another from `start`.
 * Every connected set is looked at once (not only the weakest neighbour each time, which depends
 * on the order of ties and often costs more). Infinity when four can't be reached.
 */
export function startScore(map: WorldMap, start: CountryCode): number {
  const countries = new Map<CountryCode, WorldCountry>(map.map((each) => [each.code, each]))
  const neighbours = (code: CountryCode): CountryCode[] => {
    const country = countries.get(code)
    return country ? [...country.land, ...country.sea] : []
  }

  let best = Number.POSITIVE_INFINITY
  // `frontier` holds what can be won next and `seen` everything that is or was in it, so that a
  // set of countries is not tried again in another order.
  const win = (
    frontier: readonly CountryCode[],
    seen: ReadonlySet<CountryCode>,
    left: number,
    spent: number,
  ) => {
    for (const [index, code] of frontier.entries()) {
      const country = countries.get(code)
      if (!country) continue
      const cost = spent + COST[country.level]
      if (cost >= best) continue
      if (left === 1) {
        best = cost
        continue
      }
      const added = neighbours(code).filter((next) => !seen.has(next))
      win([...frontier.slice(index + 1), ...added], new Set([...seen, ...added]), left - 1, cost)
    }
  }
  const first = neighbours(start)
  win(first, new Set([start, ...first]), WINS, 0)
  return best
}

/** 0 is an easy start, 1 or 2 a medium one, 3 or more a hard one; the same cuts on every map. */
export function startDifficulty(map: WorldMap, start: CountryCode): StartDifficulty {
  const score = startScore(map, start)
  if (score === 0) return 'easy'
  return score < 3 ? 'medium' : 'hard'
}
