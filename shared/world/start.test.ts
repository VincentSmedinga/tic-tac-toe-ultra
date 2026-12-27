import { describe, expect, it } from 'vitest'
import { ASIA } from './asia.ts'
import { EURASIA } from './eurasia.ts'
import { EUROPE } from './europe.ts'
import type { CountryCode, WorldMap } from './rules.ts'
import { startDifficulty, startScore } from './start.ts'
import type { StartDifficulty } from './start.ts'

const starts = (map: WorldMap, difficulty: StartDifficulty) =>
  map.filter(({ code }) => startDifficulty(map, code) === difficulty).map(({ code }) => code)

/** A made-up map from each country's level and its neighbours over land. */
function madeUp(
  countries: Readonly<Record<string, readonly [WorldMap[number]['level'], ...CountryCode[]]>>,
): WorldMap {
  return Object.entries(countries).map(([code, [level, ...land]]) => ({
    code,
    level,
    character: 'balanced',
    land,
    sea: [],
  }))
}

describe('the start difficulty of a country', () => {
  it('splits Europe in 17 easy, 18 medium and 12 hard starts', () => {
    expect(starts(EUROPE, 'easy')).toHaveLength(17)
    expect(starts(EUROPE, 'medium')).toHaveLength(18)
    expect(starts(EUROPE, 'hard')).toEqual([
      'BLR',
      'CYP',
      'DZA',
      'EST',
      'FIN',
      'LTU',
      'LVA',
      'MAR',
      'MLT',
      'PRT',
      'RUS',
      'TUN',
    ])
  })

  it('splits Asia in 5 easy, 21 medium and 22 hard starts, by the same cuts', () => {
    expect(starts(ASIA, 'easy')).toEqual(['IRN', 'JOR', 'SAU', 'SYR', 'TUR'])
    expect(starts(ASIA, 'medium')).toHaveLength(21)
    expect(starts(ASIA, 'hard')).toHaveLength(22)
  })

  it('splits Eurasia in 25 easy, 35 medium and 33 hard starts, by the same cuts', () => {
    expect(starts(EURASIA, 'easy')).toHaveLength(25)
    expect(starts(EURASIA, 'medium')).toHaveLength(35)
    expect(starts(EURASIA, 'hard')).toHaveLength(33)
  })

  it('has Italy, France and Germany easy, the Netherlands and Belgium medium', () => {
    for (const code of ['ITA', 'FRA', 'DEU']) expect(startDifficulty(EUROPE, code)).toBe('easy')
    for (const code of ['NLD', 'BEL']) expect(startDifficulty(EUROPE, code)).toBe('medium')
    for (const code of ['EST', 'PRT']) expect(startDifficulty(EUROPE, code)).toBe('hard')
  })

  it('takes the cheapest four, also when the weakest neighbour leads elsewhere', () => {
    // From HOM: M1 costs 1 and leads to more medium countries (1 each: 4 for four of them);
    // H1 costs 3 and opens three easy ones (3 in all). The weakest neighbour first would pay 4.
    const map = madeUp({
      HOM: ['easy', 'M1', 'H1'],
      M1: ['medium', 'HOM', 'M2'],
      M2: ['medium', 'M1', 'M3'],
      M3: ['medium', 'M2', 'M4'],
      M4: ['medium', 'M3'],
      H1: ['hard', 'HOM', 'E1', 'E2', 'E3'],
      E1: ['easy', 'H1'],
      E2: ['easy', 'H1'],
      E3: ['easy', 'H1'],
    })
    expect(startScore(map, 'HOM')).toBe(3)
  })

  it('costs nothing, 1 and 3 for an easy, medium and hard country, over land or sea', () => {
    const map: WorldMap = [
      { code: 'HOM', level: 'hard', character: 'balanced', land: ['E1'], sea: ['M1'] },
      { code: 'E1', level: 'easy', character: 'balanced', land: ['HOM'], sea: [] },
      { code: 'M1', level: 'medium', character: 'balanced', land: ['H1', 'E2'], sea: ['HOM'] },
      { code: 'H1', level: 'hard', character: 'balanced', land: ['M1'], sea: [] },
      { code: 'E2', level: 'easy', character: 'balanced', land: ['M1'], sea: [] },
    ]
    // The four others are all there is: 0 + 1 + 3 + 0; where you begin costs nothing.
    expect(startScore(map, 'HOM')).toBe(4)
    expect(startDifficulty(map, 'HOM')).toBe('hard')
  })

  it('counts exactly four countries', () => {
    const chain = madeUp({
      A: ['easy', 'B'],
      B: ['easy', 'A', 'C'],
      C: ['easy', 'B', 'D'],
      D: ['easy', 'C', 'E'],
      E: ['medium', 'D', 'F'],
      F: ['hard', 'E'],
    })
    // From A: B, C and D for nothing, then E for 1; F is the fifth and doesn't count.
    expect(startScore(chain, 'A')).toBe(1)
    expect(startDifficulty(chain, 'A')).toBe('medium')
  })
})
