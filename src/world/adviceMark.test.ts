import { describe, expect, it } from 'vitest'
import { edgeSpot, isOnScreen } from './adviceMark.ts'
import { wholeMap } from './mapView.ts'
import type { Box, Size, View } from './mapView.ts'

const frame: Box = { x: 0, y: 0, w: 1000, h: 1000 }
const size: Size = { width: 400, height: 800 }
// ×4 on the middle of the map is 1.6 px a km: the screen shows x 375–625 and y 250–750.
const zoomed: View = { cx: 500, cy: 500, zoom: 4 }
const at = (x: number, y: number, w = 10, h = 10): Box => ({ x, y, w, h })

describe('isOnScreen', () => {
  it('is true for land in the picture, also when only a corner of it is', () => {
    expect(isOnScreen(at(450, 450), zoomed, size, frame)).toBe(true)
    expect(isOnScreen(at(370, 450), zoomed, size, frame)).toBe(true)
  })

  it('is false for land beside the picture, and true for all of it when nothing is zoomed', () => {
    expect(isOnScreen(at(100, 450), zoomed, size, frame)).toBe(false)
    expect(isOnScreen(at(900, 450), zoomed, size, frame)).toBe(false)
    expect(isOnScreen(at(900, 450), wholeMap(frame), size, frame)).toBe(true)
  })
})

describe('edgeSpot', () => {
  it('points the arrow at the country: right, left and down', () => {
    expect(edgeSpot({ x: 900, y: 500 }, zoomed, size, frame, false).angle).toBeCloseTo(0, 0)
    expect(Math.abs(edgeSpot({ x: 100, y: 500 }, zoomed, size, frame, false).angle)).toBeCloseTo(
      180,
      0,
    )
    expect(edgeSpot({ x: 500, y: 2000 }, zoomed, size, frame, false).angle).toBeCloseTo(90, 0)
  })

  it('puts the button on the edge in the country’s direction, inside the surface', () => {
    const right = edgeSpot({ x: 900, y: 500 }, zoomed, size, frame, false)
    expect(right.x).toBe(400 - 78)
    expect(right.y).toBeCloseTo(400, 0)
    const left = edgeSpot({ x: 100, y: 500 }, zoomed, size, frame, false)
    expect(left.x).toBe(78)
  })

  it('stays clear of the bar at the top and of the card at the bottom', () => {
    const above = edgeSpot({ x: 500, y: -2000 }, zoomed, size, frame, false)
    expect(above.y).toBeGreaterThanOrEqual(120 + 26)
    const below = edgeSpot({ x: 500, y: 3000 }, zoomed, size, frame, true)
    expect(below.y).toBeLessThanOrEqual(800 - 8 - 26 - 800 * 0.45)
    const free = edgeSpot({ x: 500, y: 3000 }, zoomed, size, frame, false)
    expect(free.y).toBeGreaterThan(below.y)
  })

  it('never leaves the surface, whatever the direction', () => {
    for (const [x, y] of [
      [-5000, -5000],
      [5000, -5000],
      [5000, 5000],
      [-5000, 5000],
      [500, 500],
    ] as const) {
      const spot = edgeSpot({ x, y }, zoomed, size, frame, true)
      expect(spot.x).toBeGreaterThanOrEqual(78)
      expect(spot.x).toBeLessThanOrEqual(400 - 78)
      expect(spot.y).toBeGreaterThanOrEqual(146)
    }
  })
})
