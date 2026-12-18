import { describe, expect, it } from 'vitest'
import {
  FIELD_PRESETS,
  maxPlayers,
  OUTLINE_FIELDS,
  PLAYER_LIMITS,
  seatId,
  seatIndex,
  allowsTools,
} from './room.ts'

describe('the most players a field takes', () => {
  it('is the number of rows of its winning length that its cells make', () => {
    expect(maxPlayers({ width: 3, height: 3, winLength: 3 })).toBe(3)
    expect(maxPlayers({ width: 5, height: 5, winLength: 4 })).toBe(6)
    expect(maxPlayers({ width: 7, height: 7, winLength: 5 })).toBe(9)
    expect(maxPlayers({ width: 3, height: 9, winLength: 9 })).toBe(3)
  })

  it('is never more than twelve', () => {
    expect(maxPlayers({ width: 15, height: 15, winLength: 5 })).toBe(12)
    expect(maxPlayers({ width: 19, height: 19, winLength: 3 })).toBe(PLAYER_LIMITS.max)
  })

  it('counts the cells an outline has, not its box', () => {
    // The pyramid has 49 cells in a box of 91, the plus 45 in a box of 81.
    expect(maxPlayers(OUTLINE_FIELDS.pyramid)).toBe(9)
    expect(maxPlayers(OUTLINE_FIELDS.plus)).toBe(9)
  })

  it('is at least two on every field a room accepts', () => {
    for (const field of FIELD_PRESETS) expect(maxPlayers(field)).toBeGreaterThanOrEqual(2)
    // The smallest: three cells a side, and a row as long as the field allows.
    for (let side = 3; side <= 19; side += 2) {
      expect(maxPlayers({ width: side, height: 3, winLength: side })).toBeGreaterThanOrEqual(2)
    }
  })
})

describe('the seats of a room', () => {
  it('are found back from their names', () => {
    for (let index = 0; index < PLAYER_LIMITS.max; index++)
      expect(seatIndex(seatId(index))).toBe(index)
    expect(seatIndex('2')).toBeNaN()
    expect(seatIndex('Y')).toBeNaN()
  })
})

describe('which fields are played with tools', () => {
  it('is one of more than 36 cells, an outline counting the cells it has', () => {
    expect(allowsTools({ width: 5, height: 7, winLength: 4 })).toBe(false)
    expect(allowsTools({ width: 7, height: 7, winLength: 5 })).toBe(true)
    expect(allowsTools({ width: 3, height: 13, winLength: 3 })).toBe(true)
    expect(allowsTools(OUTLINE_FIELDS.pyramid)).toBe(true)
  })
})
