import { describe, expect, it } from 'vitest'
import { COUNTRY_CODES } from '../../shared/world/countries.ts'
import { OUTSIDE } from '../../shared/world/country.ts'
import { labelSpot } from './geometry.ts'
import { realGeometry } from './testMap.ts'

const geometry = realGeometry()

describe('the geometry of the map', () => {
  it('has the land of the 47 countries and of the land outside the world', () => {
    expect(Object.keys(geometry.land).sort()).toEqual([...COUNTRY_CODES, OUTSIDE].sort())
    for (const [code, shape] of Object.entries(geometry.land)) {
      expect(shape.d.startsWith('M'), code).toBe(true)
      expect(shape.label.room, code).toBeGreaterThan(0)
    }
  })

  it('has a frame that is the map with y down, in km, and every country inside it', () => {
    const { frame } = geometry
    expect(frame.w).toBeGreaterThan(6000)
    expect(frame.h).toBeGreaterThan(7000)
    // The Netherlands lies north of Libya: a smaller y on the screen.
    const nl = geometry.land.NLD
    const ly = geometry.land.LBY
    expect(nl && ly && nl.box.y < ly.box.y).toBe(true)
    for (const [code, shape] of Object.entries(geometry.land)) {
      expect(shape.box.x, code).toBeGreaterThanOrEqual(frame.x - 1)
      expect(shape.box.y, code).toBeGreaterThanOrEqual(frame.y - 1)
      expect(shape.box.x + shape.box.w, code).toBeLessThanOrEqual(frame.x + frame.w + 1)
      expect(shape.box.y + shape.box.h, code).toBeLessThanOrEqual(frame.y + frame.h + 1)
    }
  })

  it('has sea for countries with a coast and none for those without', () => {
    expect(geometry.sea.NLD).toBeTruthy()
    expect(geometry.sea.OUT).toBeTruthy()
    // Austria has no coast.
    expect(geometry.sea.AUT).toBeUndefined()
  })

  it('has borders over land and over sea as lines', () => {
    expect(geometry.landBorders.startsWith('M')).toBe(true)
    expect(geometry.seaBorders.startsWith('M')).toBe(true)
    expect(geometry.landBorders).not.toContain('Z')
  })

  it('puts the label of a country on its own land', () => {
    // Luxembourg is the smallest: its label is inside its box.
    const lux = geometry.land.LUX
    expect(lux).toBeDefined()
    if (!lux) return
    expect(lux.label.x).toBeGreaterThan(lux.box.x)
    expect(lux.label.x).toBeLessThan(lux.box.x + lux.box.w)
    expect(lux.label.y).toBeGreaterThan(lux.box.y)
    expect(lux.label.y).toBeLessThan(lux.box.y + lux.box.h)
  })
})

describe('labelSpot', () => {
  it('is the middle of a square', () => {
    const spot = labelSpot([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ])
    expect(spot.x).toBeCloseTo(5)
    expect(spot.y).toBeCloseTo(5)
    expect(spot.room).toBeCloseTo(10)
  })

  it('stays on the land of an L whose middle is in the bay', () => {
    // An L: the centroid of its area lies in the foot's stretch of land, at the height of the
    // middle, and the label goes in the longest stretch there.
    const spot = labelSpot([
      [0, 0],
      [2, 0],
      [2, 8],
      [10, 8],
      [10, 10],
      [0, 10],
    ])
    expect(spot.x).toBeGreaterThanOrEqual(0)
    expect(spot.x).toBeLessThanOrEqual(10)
    // The point is inside the L.
    const inside =
      (spot.x >= 0 && spot.x <= 2 && spot.y >= 0 && spot.y <= 10) ||
      (spot.x >= 0 && spot.x <= 10 && spot.y >= 8 && spot.y <= 10)
    expect(inside).toBe(true)
  })
})
