/**
 * The maths of looking at the map: pure functions, tested without a browser (`mapView.test.ts`).
 * A `View` is the middle of what is shown and how far it is zoomed; `useMapView` turns pointers
 * into views. Docs: docs/architecture/world.md, The world screen.
 */

import type { MapId } from '../../shared/world/maps.ts'

/** A rectangle in the map's own units (km), y down, as the SVG draws it. */
export interface Box {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/** The size of the surface the map is shown on, in pixels. */
export interface Size {
  readonly width: number
  readonly height: number
}

/** A point on the surface, in pixels from its top left corner. */
export interface Point {
  readonly x: number
  readonly y: number
}

/** What is shown: its middle in map units, and the zoom, where 1 is the whole map. */
export interface View {
  readonly cx: number
  readonly cy: number
  readonly zoom: number
}

/**
 * How far each map can be zoomed in. Europe: Luxembourg needs about ×14 to be 44 px wide. Asia:
 * Singapore and Bahrain are only 13 and 15 px on a phone at ×16; ×32 is about as close as Europe's
 * ×16, where the 2 km detail of the map still looks smooth (docs/plan.md, World).
 */
export const MAX_ZOOMS: Readonly<Record<MapId, number>> = { europe: 16, asia: 32, eurasia: 64 }

/** The maximum zoom when no map gives one: Europe's. */
export const MAX_ZOOM = MAX_ZOOMS.europe

/** What one button press of + or − multiplies the zoom with. */
export const ZOOM_STEP = 2

/** How far a pointer may move and still be a tap, in pixels. */
export const TAP_SLOP = 8

/** The surface used while nothing has measured it (tests, the first render). */
export const DEFAULT_SIZE: Size = { width: 390, height: 700 }

/** The pixels one map unit takes when the whole map is shown. */
function fitScale(size: Size, frame: Box): number {
  return Math.min(size.width / frame.w, size.height / frame.h)
}

/** The pixels one map unit takes in this view. */
export function pixelsPerUnit(view: View, size: Size, frame: Box): number {
  return fitScale(size, frame) * view.zoom
}

/** The `viewBox` that draws this view on a surface of this size: its aspect is the surface's. */
export function viewBoxOf(view: View, size: Size, frame: Box): Box {
  const scale = pixelsPerUnit(view, size, frame)
  const w = size.width / scale
  const h = size.height / scale
  return { x: view.cx - w / 2, y: view.cy - h / 2, w, h }
}

/** The whole map, in the middle. */
export function wholeMap(frame: Box): View {
  return { cx: frame.x + frame.w / 2, cy: frame.y + frame.h / 2, zoom: 1 }
}

/** Keeps the zoom in range and the map in the surface: what shows is never only the sea around it. */
export function clampView(view: View, size: Size, frame: Box, maxZoom = MAX_ZOOM): View {
  const zoom = Math.min(maxZoom, Math.max(1, view.zoom))
  const box = viewBoxOf({ ...view, zoom }, size, frame)
  // A map smaller than the surface sits in the middle; a bigger one doesn't leave it.
  const within = (middle: number, half: number, from: number, length: number) =>
    half * 2 >= length
      ? from + length / 2
      : Math.min(from + length - half, Math.max(from + half, middle))
  return {
    cx: within(view.cx, box.w / 2, frame.x, frame.w),
    cy: within(view.cy, box.h / 2, frame.y, frame.h),
    zoom,
  }
}

/** The map point that is under a point of the surface. */
export function mapPointAt(view: View, size: Size, frame: Box, at: Point): Point {
  const box = viewBoxOf(view, size, frame)
  const scale = pixelsPerUnit(view, size, frame)
  return { x: box.x + at.x / scale, y: box.y + at.y / scale }
}

/** Zooms by a factor around a point of the surface, which stays where it is. */
export function zoomAround(
  view: View,
  size: Size,
  frame: Box,
  at: Point,
  factor: number,
  maxZoom = MAX_ZOOM,
): View {
  const zoom = Math.min(maxZoom, Math.max(1, view.zoom * factor))
  const before = mapPointAt(view, size, frame, at)
  const scale = fitScale(size, frame) * zoom
  // The point keeps its place: its distance to the middle of the surface changes with the scale.
  const next: View = {
    cx: before.x - (at.x - size.width / 2) / scale,
    cy: before.y - (at.y - size.height / 2) / scale,
    zoom,
  }
  return clampView(next, size, frame, maxZoom)
}

/** Moves the map by pixels, the way a finger drags it. */
export function panBy(
  view: View,
  size: Size,
  frame: Box,
  dx: number,
  dy: number,
  maxZoom = MAX_ZOOM,
): View {
  const scale = pixelsPerUnit(view, size, frame)
  const moved = { ...view, cx: view.cx - dx / scale, cy: view.cy - dy / scale }
  return clampView(moved, size, frame, maxZoom)
}

/** The view that shows a box of the map with a margin (a share of the box) around it. */
export function fitBox(box: Box, size: Size, frame: Box, margin = 0.25, maxZoom = MAX_ZOOM): View {
  const w = box.w * (1 + 2 * margin)
  const h = box.h * (1 + 2 * margin)
  const zoom = Math.min(size.width / w, size.height / h) / fitScale(size, frame)
  return clampView({ cx: box.x + box.w / 2, cy: box.y + box.h / 2, zoom }, size, frame, maxZoom)
}

/** The box around boxes. */
export function unionOf(boxes: readonly Box[]): Box | null {
  const [first, ...rest] = boxes
  if (!first) return null
  let [x0, y0, x1, y1] = [first.x, first.y, first.x + first.w, first.y + first.h]
  for (const box of rest) {
    x0 = Math.min(x0, box.x)
    y0 = Math.min(y0, box.y)
    x1 = Math.max(x1, box.x + box.w)
    y1 = Math.max(y1, box.y + box.h)
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/** What a CSS transform has to be, drawn over the map as `from`, to look like the map as `to`. */
export interface Transform {
  readonly x: number
  readonly y: number
  readonly scale: number
}

/**
 * While a finger moves, only a CSS transform of the wrapper changes, which the compositor does
 * without drawing the map again; when it lifts, the view moves into the `viewBox` and this is reset.
 */
export function transformBetween(from: View, to: View, size: Size, frame: Box): Transform {
  const a = viewBoxOf(from, size, frame)
  const b = viewBoxOf(to, size, frame)
  const scale = pixelsPerUnit(to, size, frame)
  return {
    x: (a.x - b.x) * scale,
    y: (a.y - b.y) * scale,
    scale: pixelsPerUnit(to, size, frame) / pixelsPerUnit(from, size, frame),
  }
}

/** The CSS of a transform, with its origin in the top left corner. */
export function cssTransform({ x, y, scale }: Transform): string {
  return `translate(${x}px, ${y}px) scale(${scale})`
}

/** The distance between two points. */
export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** Halfway between two points. */
export function middleOf(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

/**
 * A pinch from one position of two fingers to the next: the map zooms with the distance between
 * them and follows the point between them.
 */
export function pinch(
  view: View,
  size: Size,
  frame: Box,
  from: readonly [Point, Point],
  to: readonly [Point, Point],
  maxZoom = MAX_ZOOM,
): View {
  const was = distance(from[0], from[1])
  const now = distance(to[0], to[1])
  const factor = was > 0 && now > 0 ? now / was : 1
  const centre = middleOf(from[0], from[1])
  const zoomed = zoomAround(view, size, frame, centre, factor, maxZoom)
  const moved = middleOf(to[0], to[1])
  return panBy(zoomed, size, frame, moved.x - centre.x, moved.y - centre.y, maxZoom)
}

/** The factor of a wheel turn: a trackpad pinch (`ctrlKey`) sends smaller steps than a wheel. */
export function wheelFactor(deltaY: number, deltaMode: number, ctrlKey: boolean): number {
  const pixels = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY
  return Math.exp(-pixels * (ctrlKey ? 0.01 : 0.002))
}
