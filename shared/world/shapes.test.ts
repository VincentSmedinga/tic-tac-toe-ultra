import { describe, expect, it } from 'vitest'
import { SHAPE_IDS, type ShapeId } from '../shapes.ts'
import { ASIA_COUNTRY_CODES } from './asia-countries.ts'
import { ASIA } from './asia.ts'
import { COUNTRY_CODES } from './countries.ts'
import { EURASIA } from './eurasia.ts'
import { EUROPE } from './europe.ts'
import { COUNTRY_SHAPES, botShapeFor } from './shapes.ts'

const CODES = [...new Set<string>([...COUNTRY_CODES, ...ASIA_COUNTRY_CODES])]

describe('the shapes of the countries', () => {
  it('gives every country of both maps a pair of two different shapes, and no other country one', () => {
    expect(CODES).toHaveLength(93)
    expect(Object.keys(COUNTRY_SHAPES).sort()).toEqual([...CODES].sort())
    for (const code of CODES) {
      const [primary, secondary] = COUNTRY_SHAPES[code] ?? []
      expect(SHAPE_IDS).toContain(primary)
      expect(SHAPE_IDS).toContain(secondary)
      expect(primary).not.toBe(secondary)
    }
  })

  it('gives no two neighbours, by land or sea, on any of the three maps, the same primary or the same secondary shape', () => {
    for (const map of [EUROPE, ASIA, EURASIA]) {
      for (const { code, land, sea } of map) {
        for (const other of [...land, ...sea]) {
          const [a1, a2] = COUNTRY_SHAPES[code] ?? []
          const [b1, b2] = COUNTRY_SHAPES[other] ?? []
          expect(a1, `${code} and ${other} share a primary shape`).not.toBe(b1)
          expect(a2, `${code} and ${other} share a secondary shape`).not.toBe(b2)
        }
      }
    }
  })

  it('uses each of the 36 shapes as primary one to four times and as secondary two to four times', () => {
    const count = (index: 0 | 1) => {
      const counts = new Map<ShapeId, number>(SHAPE_IDS.map((id) => [id, 0]))
      for (const pair of Object.values(COUNTRY_SHAPES)) {
        const id = pair[index]
        counts.set(id, (counts.get(id) ?? 0) + 1)
      }
      return counts
    }
    for (const [id, n] of count(0)) {
      expect(n, `${id} as primary`).toBeGreaterThanOrEqual(1)
      expect(n, `${id} as primary`).toBeLessThanOrEqual(4)
    }
    for (const [id, n] of count(1)) {
      expect(n, `${id} as secondary`).toBeGreaterThanOrEqual(2)
      expect(n, `${id} as secondary`).toBeLessThanOrEqual(4)
    }
  })

  it('plays the primary shape, and the secondary when the attacker has the primary', () => {
    expect(botShapeFor('FRA', 'circle')).toBe('heart')
    expect(botShapeFor('FRA', 'heart')).toBe('fort')
    expect(botShapeFor('TUR', 'moon')).toBe('star')
    expect(() => botShapeFor('XXX', 'cross')).toThrow()
  })
})
