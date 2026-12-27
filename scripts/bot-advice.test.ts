import { describe, expect, it } from 'vitest'
import { adviceRows, clearly, LEVEL_PAIRS, playAdviceGame, wilson } from './bot-advice.ts'

/** A small field, so that a game is quick; the rules are the same. */
const SMALL = { width: 5, height: 5, winLength: 4 } as const

describe('the games of the advice on characters', () => {
  it('has a row for every pair of characters and a pair of levels for every pair in a world', () => {
    expect(adviceRows('medium', 'easy')).toHaveLength(25)
    expect(LEVEL_PAIRS).toHaveLength(9)
  })

  it('plays games to their end, the same every time', () => {
    const [row] = adviceRows('medium', 'medium')
    if (row === undefined) throw new Error('no row')
    const first = Array.from({ length: 4 }, (_, game) => playAdviceGame(row, game, SMALL))
    const again = Array.from({ length: 4 }, (_, game) => playAdviceGame(row, game, SMALL))
    expect(again).toEqual(first)
  })

  it('knows a clear difference from chance', () => {
    const [low, high] = wilson(50, 100)
    expect(low).toBeLessThan(0.5)
    expect(high).toBeGreaterThan(0.5)
    expect(clearly([200, 100, 100, 100, 100], 400).up).toEqual([0])
    expect(clearly([100, 100, 100, 100, 20], 400).down).toEqual([4])
    expect(clearly([100, 101, 99, 100, 102], 400)).toEqual({ up: [], down: [] })
  })
})
