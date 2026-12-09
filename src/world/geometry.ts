/**
 * The map of `shared/world/map.topo.json` turned into what the screen draws: one SVG path per
 * country's land and sea, the borders as two paths, and where a label goes. This file holds
 * `topojson-client`, so it is only ever loaded lazily, by `loadMap.ts`, when the world screen opens.
 */
import { feature, mesh } from 'topojson-client'
import type { MultiPolygon, Polygon } from 'geojson'
import type { GeometryCollection, Topology } from 'topojson-specification'
import { OUTSIDE } from '../../shared/world/country.ts'
import type { Box } from './mapView.ts'

/** The data file's two objects. */
export type WorldTopology = Topology<{ land: GeometryCollection; sea: GeometryCollection }>

/** Where a label goes, and how much room the country has there. */
export interface LabelSpot {
  readonly x: number
  readonly y: number
  /** The width of the land at the label, in map units. */
  readonly room: number
}

export interface LandShape {
  /** The land as an SVG path. */
  readonly d: string
  readonly label: LabelSpot
  /** The box round all of its land. */
  readonly box: Box
}

/** The map as the screen draws it. Units are km, with y down, so the frame is an SVG `viewBox`. */
export interface MapGeometry {
  readonly frame: Box
  /** The land of every country, and of the land outside the world under `OUT`. */
  readonly land: Readonly<Record<string, LandShape>>
  /** The sea of every country with a coast, and of the land outside the world. */
  readonly sea: Readonly<Record<string, string>>
  /** The borders over land, as one path. */
  readonly landBorders: string
  /** The borders over sea, as one path. */
  readonly seaBorders: string
}

type Ring = readonly (readonly number[])[]

/** Metres, y north, into km, y down, rounded to 100 m: more detail is not in the data. */
function project([x = 0, y = 0]: readonly number[]): [number, number] {
  return [Math.round(x / 100) / 10, Math.round(-y / 100) / 10]
}

function ringPoints(ring: Ring): [number, number][] {
  const points: [number, number][] = []
  for (const position of ring) {
    const point = project(position)
    const last = points.at(-1)
    if (last?.[0] !== point[0] || last[1] !== point[1]) points.push(point)
  }
  return points
}

function linePath(points: readonly (readonly [number, number])[], close: boolean): string {
  if (points.length < 2) return ''
  return `M${points.map(([x, y]) => `${x} ${y}`).join('L')}${close ? 'Z' : ''}`
}

/** The area of a ring (shoelace), positive when it runs one way and negative the other. */
function signedArea(points: readonly (readonly [number, number])[]): number {
  let sum = 0
  for (const [index, [x1, y1]] of points.entries()) {
    const [x2, y2] = points[(index + 1) % points.length] ?? [x1, y1]
    sum += x1 * y2 - x2 * y1
  }
  return sum / 2
}

function boxOf(points: readonly (readonly [number, number])[]): Box {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of points) {
    x0 = Math.min(x0, x)
    y0 = Math.min(y0, y)
    x1 = Math.max(x1, x)
    y1 = Math.max(y1, y)
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/**
 * Where a label goes in a polygon: on the level of its middle (by area), in the middle of the
 * longest stretch of land there, so that a country that bends (Norway, Italy) is labelled on its land.
 */
export function labelSpot(outer: readonly (readonly [number, number])[]): LabelSpot {
  let [cx, cy] = [0, 0]
  const area = signedArea(outer)
  for (const [index, [x1, y1]] of outer.entries()) {
    const [x2, y2] = outer[(index + 1) % outer.length] ?? [x1, y1]
    const cross = x1 * y2 - x2 * y1
    cx += (x1 + x2) * cross
    cy += (y1 + y2) * cross
  }
  const box = boxOf(outer)
  if (area === 0) return { x: box.x + box.w / 2, y: box.y + box.h / 2, room: box.w }
  cx /= 6 * area
  cy /= 6 * area

  const crossings: number[] = []
  for (const [index, [x1, y1]] of outer.entries()) {
    const [x2, y2] = outer[(index + 1) % outer.length] ?? [x1, y1]
    if (y1 > cy !== y2 > cy) crossings.push(x1 + ((cy - y1) / (y2 - y1)) * (x2 - x1))
  }
  crossings.sort((a, b) => a - b)
  let best: LabelSpot = { x: cx, y: cy, room: 0 }
  for (let index = 0; index + 1 < crossings.length; index += 2) {
    const [from = 0, to = 0] = [crossings[index], crossings[index + 1]]
    if (to - from > best.room) best = { x: (from + to) / 2, y: cy, room: to - from }
  }
  return best.room > 0 ? best : { x: box.x + box.w / 2, y: box.y + box.h / 2, room: box.w }
}

/** The path, the box and the label of a country's land or sea, from its polygons. */
function shapeOf(rings: Ring[][]): LandShape {
  let d = ''
  let biggest: { area: number; outer: [number, number][] } | null = null
  const all: [number, number][] = []
  for (const polygon of rings) {
    for (const [index, ring] of polygon.entries()) {
      const points = ringPoints(ring)
      d += linePath(points, true)
      all.push(...points)
      if (index !== 0) continue
      const area = Math.abs(signedArea(points))
      if (!biggest || area > biggest.area) biggest = { area, outer: points }
    }
  }
  const outer = biggest?.outer ?? all
  return { d, label: labelSpot(outer), box: boxOf(all.length > 0 ? all : [[0, 0]]) }
}

function pathOfRings(polygons: Ring[][]): string {
  return polygons
    .map((polygon) => polygon.map((ring) => linePath(ringPoints(ring), true)).join(''))
    .join('')
}

function polygonsOf(geometry: Polygon | MultiPolygon): Ring[][] {
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
}

function lines(multi: { coordinates: readonly Ring[] }): string {
  return multi.coordinates.map((line) => linePath(ringPoints(line), false)).join('')
}

/** Builds the paths of the whole map. Takes a few tens of milliseconds for the real data. */
export function buildGeometry(topology: WorldTopology): MapGeometry {
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = topology.bbox ?? []
  const [left, top] = project([x0, y1])
  const [right, bottom] = project([x1, y0])
  const frame: Box = { x: left, y: top, w: right - left, h: bottom - top }

  const land: Record<string, LandShape> = {}
  for (const { id, geometry } of feature(topology, topology.objects.land).features) {
    if (id === undefined || (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon'))
      continue
    land[String(id)] = shapeOf(polygonsOf(geometry))
  }
  const sea: Record<string, string> = {}
  for (const { id, geometry } of feature(topology, topology.objects.sea).features) {
    if (id === undefined || (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon'))
      continue
    sea[String(id)] = pathOfRings(polygonsOf(geometry))
  }

  return {
    frame,
    land,
    sea,
    landBorders: lines(mesh(topology, topology.objects.land, (a, b) => a !== b)),
    seaBorders: lines(mesh(topology, topology.objects.sea, (a, b) => a !== b)),
  }
}

/** Whether a code is the land outside the world. */
export function isOutside(code: string): boolean {
  return code === OUTSIDE
}
