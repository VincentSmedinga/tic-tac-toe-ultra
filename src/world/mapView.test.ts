import { describe, expect, it } from 'vitest'
import {
  MAX_ZOOM,
  MAX_ZOOMS,
  clampView,
  cssTransform,
  fitBox,
  mapPointAt,
  panBy,
  pinch,
  pixelsPerUnit,
  transformBetween,
  unionOf,
  viewBoxOf,
  wheelFactor,
  wholeMap,
  zoomAround,
} from './mapView.ts'
import type { Box, Size } from './mapView.ts'

// A map twice as tall as wide on a surface of 400 × 400: the whole map is 200 px wide.
const frame: Box = { x: -100, y: -200, w: 200, h: 400 }
const size: Size = { width: 400, height: 400 }

describe('the view of the map', () => {
  it('shows the whole map, in the middle, at zoom 1', () => {
    const view = wholeMap(frame)
    expect(view).toEqual({ cx: 0, cy: 0, zoom: 1 })
    const box = viewBoxOf(view, size, frame)
    // The surface is wider than the map: the box is as high as the map and wider than it.
    expect(box.h).toBeCloseTo(400)
    expect(box.w).toBeCloseTo(400)
    expect(box.x).toBeCloseTo(-200)
    expect(pixelsPerUnit(view, size, frame)).toBeCloseTo(1)
  })

  it('has a viewBox with the aspect of the surface, whatever the zoom', () => {
    const box = viewBoxOf({ cx: 10, cy: 20, zoom: 4 }, { width: 300, height: 600 }, frame)
    expect(box.w / box.h).toBeCloseTo(0.5)
    expect(box.w).toBeCloseTo(300 / (1.5 * 4))
  })

  it('never zooms out beyond the whole map or in beyond the maximum', () => {
    expect(clampView({ cx: 0, cy: 0, zoom: 0.2 }, size, frame).zoom).toBe(1)
    expect(clampView({ cx: 0, cy: 0, zoom: 99 }, size, frame).zoom).toBe(MAX_ZOOM)
  })

  it('has a maximum per map: ×16 for Europe, ×32 for Asia, ×64 for Eurasia', () => {
    expect(MAX_ZOOMS).toEqual({ europe: 16, asia: 32, eurasia: 64 })
    expect(MAX_ZOOM).toBe(MAX_ZOOMS.europe)
    for (const max of [MAX_ZOOMS.europe, MAX_ZOOMS.asia, MAX_ZOOMS.eurasia]) {
      expect(clampView({ cx: 0, cy: 0, zoom: 99 }, size, frame, max).zoom).toBe(max)
      expect(clampView({ cx: 0, cy: 0, zoom: 20 }, size, frame, max).zoom).toBe(Math.min(20, max))
      const centre = { x: 200, y: 200 }
      expect(zoomAround({ cx: 0, cy: 0, zoom: max / 2 }, size, frame, centre, 4, max).zoom).toBe(
        max,
      )
      expect(panBy({ cx: 0, cy: 0, zoom: 99 }, size, frame, 1, 1, max).zoom).toBe(max)
      expect(fitBox({ x: 0, y: 0, w: 0.01, h: 0.01 }, size, frame, 0.25, max).zoom).toBe(max)
      const fingers = [
        [
          { x: 190, y: 200 },
          { x: 210, y: 200 },
        ],
        [
          { x: 100, y: 200 },
          { x: 300, y: 200 },
        ],
      ] as const
      expect(pinch({ cx: 0, cy: 0, zoom: max / 2 }, size, frame, ...fingers, max).zoom).toBe(max)
    }
  })

  it('keeps the surface on the map when it is panned too far', () => {
    const zoomed = { cx: 1000, cy: -1000, zoom: 4 }
    const view = clampView(zoomed, size, frame)
    const box = viewBoxOf(view, size, frame)
    expect(box.x + box.w).toBeCloseTo(frame.x + frame.w)
    expect(box.y).toBeCloseTo(frame.y)
  })

  it('centres a map that is smaller than the surface', () => {
    const view = clampView({ cx: 50, cy: 80, zoom: 1 }, size, frame)
    // The surface is wider than the map, so only the height can move.
    expect(view.cx).toBeCloseTo(0)
    expect(view.cy).toBeCloseTo(0)
  })

  it('zooms around a point, which stays where it is', () => {
    const at = { x: 300, y: 120 }
    const start = clampView({ cx: 0, cy: 0, zoom: 2 }, size, frame)
    const before = mapPointAt(start, size, frame, at)
    const next = zoomAround(start, size, frame, at, 2)
    expect(next.zoom).toBe(4)
    const after = mapPointAt(next, size, frame, at)
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
  })

  it('keeps a zoom that was clamped around its point too, unless the map ends', () => {
    const start = { cx: 0, cy: 0, zoom: MAX_ZOOM }
    const next = zoomAround(start, size, frame, { x: 200, y: 200 }, 2)
    expect(next.zoom).toBe(MAX_ZOOM)
  })

  it('pans by the pixels a finger moved', () => {
    const start = clampView({ cx: 0, cy: 0, zoom: 4 }, size, frame)
    const next = panBy(start, size, frame, 40, -20)
    const scale = pixelsPerUnit(start, size, frame)
    expect(next.cx).toBeCloseTo(start.cx - 40 / scale)
    expect(next.cy).toBeCloseTo(start.cy + 20 / scale)
  })

  it('pinches: zooms with the distance and follows the point between the fingers', () => {
    const start = clampView({ cx: 0, cy: 0, zoom: 2 }, size, frame)
    const from: [{ x: number; y: number }, { x: number; y: number }] = [
      { x: 150, y: 200 },
      { x: 250, y: 200 },
    ]
    const to: [{ x: number; y: number }, { x: number; y: number }] = [
      { x: 100, y: 200 },
      { x: 300, y: 200 },
    ]
    const next = pinch(start, size, frame, from, to)
    expect(next.zoom).toBeCloseTo(4)
    // The map point that was between the fingers is still between them.
    const was = mapPointAt(start, size, frame, { x: 200, y: 200 })
    const now = mapPointAt(next, size, frame, { x: 200, y: 200 })
    expect(now.x).toBeCloseTo(was.x)
    expect(now.y).toBeCloseTo(was.y)
  })

  it('fits a box of the map with a margin, never beyond the zoom range', () => {
    const view = fitBox({ x: -10, y: -10, w: 20, h: 20 }, size, frame, 0.5)
    // 40 units of margin box on 400 px: ten pixels a unit, the whole map is one.
    expect(pixelsPerUnit(view, size, frame)).toBeCloseTo(10)
    expect(fitBox({ x: 0, y: 0, w: 0.1, h: 0.1 }, size, frame).zoom).toBe(MAX_ZOOM)
    expect(fitBox(frame, size, frame).zoom).toBe(1)
  })

  it('unites boxes', () => {
    expect(unionOf([])).toBeNull()
    expect(
      unionOf([
        { x: 0, y: 0, w: 10, h: 10 },
        { x: 20, y: -5, w: 5, h: 5 },
      ]),
    ).toEqual({ x: 0, y: -5, w: 25, h: 15 })
  })

  it('has a wheel that zooms in for a turn away from the user and out for a turn towards', () => {
    expect(wheelFactor(-100, 0, false)).toBeGreaterThan(1)
    expect(wheelFactor(100, 0, false)).toBeLessThan(1)
    // A trackpad pinch sends small numbers that must zoom as much as a wheel does with big ones.
    expect(wheelFactor(-10, 0, true)).toBeGreaterThan(wheelFactor(-10, 0, false))
    // Lines count for more than pixels.
    expect(wheelFactor(-1, 1, false)).toBeCloseTo(wheelFactor(-16, 0, false))
  })
})

describe('the transform while a finger is down', () => {
  it('is nothing for a view that did not change', () => {
    const view = clampView({ cx: 5, cy: 5, zoom: 3 }, size, frame)
    expect(transformBetween(view, view, size, frame)).toEqual({ x: 0, y: 0, scale: 1 })
  })

  it('scales by the change of zoom and moves with the pan', () => {
    // At zoom 4 the map is wider than the surface, so it can move sideways.
    const from = clampView({ cx: 0, cy: 0, zoom: 4 }, size, frame)
    const to = panBy(from, size, frame, 30, 10)
    const { x, y, scale } = transformBetween(from, to, size, frame)
    expect(scale).toBeCloseTo(1)
    expect(x).toBeCloseTo(30)
    expect(y).toBeCloseTo(10)
  })

  it('puts a map point where the live view has it, with the transform on the old drawing', () => {
    const from = clampView({ cx: 0, cy: 0, zoom: 2 }, size, frame)
    const at = { x: 250, y: 100 }
    const to = zoomAround(from, size, frame, at, 2)
    const transform = transformBetween(from, to, size, frame)
    // A map point under `p` in the old drawing is under `p * scale + translate` after the transform.
    const point = mapPointAt(from, size, frame, at)
    const box = viewBoxOf(from, size, frame)
    const scaleFrom = pixelsPerUnit(from, size, frame)
    const drawn = { x: (point.x - box.x) * scaleFrom, y: (point.y - box.y) * scaleFrom }
    const shown = {
      x: drawn.x * transform.scale + transform.x,
      y: drawn.y * transform.scale + transform.y,
    }
    const live = mapPointAt(to, size, frame, shown)
    expect(live.x).toBeCloseTo(point.x)
    expect(live.y).toBeCloseTo(point.y)
    // A zoom around a point leaves that point where it was.
    expect(shown.x).toBeCloseTo(at.x)
    expect(shown.y).toBeCloseTo(at.y)
  })

  it('is written as a CSS transform from the top left corner', () => {
    expect(cssTransform({ x: 3, y: -4, scale: 2 })).toBe('translate(3px, -4px) scale(2)')
  })
})
