/**
 * The map of the world mode: `node scripts/world-map.ts` (or `pnpm world-map`) writes
 * `shared/world/countries.ts` (the 47 countries, their land, level and neighbours) and
 * `shared/world/map.topo.json` (their land and sea and the land outside the world, to draw).
 *
 * It downloads one pinned release of Natural Earth (public domain) into `node_modules/.cache/`,
 * checks it, and builds everything from it in about five seconds; the same input gives the same
 * files. The decisions behind it are in docs/plan.md, World; how it works, and the rules the tests
 * check, in docs/architecture/world.md.
 *
 * 1. The countries of Natural Earth's Dutch point-of-view file, with the small ones merged into
 *    their neighbour (`MERGED`), Russia cut at 60° E, and everything else in the frame as the land
 *    outside the world (`OUT`). Projected to Lambert azimuthal equal-area, so areas are true.
 * 2. The sea: a point every 4 km along every coast (simplified to 2 km), a Voronoi diagram of the
 *    points, and each cell to the owner of its point. So every country takes the sea nearest to it.
 * 3. The neighbours: two countries whose land plus sea share an edge (a point doesn't count), from
 *    the full-detail land, because simplifying can remove a border; over land when their land does.
 * 4. The map to draw: land and sea simplified to 2 km, without islands under 5 km², as TopoJSON.
 */
import { Delaunay } from 'd3-delaunay'
import mapshaper from 'mapshaper'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import prettier from 'prettier'
import { neighbors } from 'topojson-client'
import type { Feature, FeatureCollection, MultiPolygon, Polygon, Position } from 'geojson'
import type { GeometryCollection, Topology } from 'topojson-specification'
import { levelOf, OUTSIDE } from '../shared/world/country.ts'

/** Natural Earth 1:10m admin 0, the Dutch point of view, of release v5.1.2 (2022-05-13). */
const NATURAL_EARTH = {
  release: 'v5.1.2',
  commit: 'f1890d9f152c896d250a77557a5751a93d494776',
  file: 'geojson/ne_10m_admin_0_countries_nld.geojson',
  sha256: '9a8327cdff482625ffdb17b982203e23f90ef97a4265becc3c98dc66c145539f',
}

/** The 47 countries, by ISO 3166 alpha-3 (Natural Earth's `ADM0_A3`, which has `KOS` for Kosovo). */
// prettier-ignore
export const WORLD = [
  'ALB', 'AUT', 'BEL', 'BGR', 'BIH', 'BLR', 'CHE', 'CYP', 'CZE', 'DEU', 'DNK', 'DZA',
  'EGY', 'ESP', 'EST', 'FIN', 'FRA', 'GBR', 'GRC', 'HRV', 'HUN', 'IRL', 'ISL', 'ITA',
  'KOS', 'LBY', 'LTU', 'LUX', 'LVA', 'MAR', 'MDA', 'MKD', 'MLT', 'MNE', 'NLD', 'NOR',
  'POL', 'PRT', 'ROU', 'RUS', 'SRB', 'SVK', 'SVN', 'SWE', 'TUN', 'TUR', 'UKR',
] as const

/** What Natural Earth draws on its own and the world counts as part of a neighbour. */
const MERGED: Readonly<Record<string, (typeof WORLD)[number]>> = {
  VAT: 'ITA', // Vatican City
  SMR: 'ITA', // San Marino
  MCO: 'FRA', // Monaco
  LIE: 'CHE', // Liechtenstein
  AND: 'ESP', // Andorra
  GIB: 'ESP', // Gibraltar
  JEY: 'GBR', // Jersey
  GGY: 'GBR', // Guernsey
  IMN: 'GBR', // Isle of Man
  ALD: 'FIN', // Åland
  FRO: 'DNK', // the Faroes
  CYN: 'CYP', // Northern Cyprus
  CNM: 'CYP', // the UN buffer zone
  ESB: 'CYP', // Dhekelia, a British base
  WSB: 'CYP', // Akrotiri, a British base
  SAH: 'MAR', // Western Sahara
}

/** The world's edges in degrees: from 25° W (without the Azores) to 60° E (Russia cut there). */
const WEST = -25
const EAST = 60

/** Lambert azimuthal equal-area centred on 10° E 52° N, as Europe's EPSG:3035, in metres. */
const PROJECTION = '+proj=laea +lat_0=52 +lon_0=10 +x_0=0 +y_0=0 +ellps=GRS80 +units=m'

/** Sea around the land, in metres, on every side of the frame. */
const MARGIN = 150_000
/** The coasts that share out the sea are simplified to this, in metres. */
const COAST_DETAIL = 2_000
/** A point every this many metres along the coasts. */
const COAST_STEP = 4_000
/** The map to draw is simplified to this, in metres. */
const MAP_DETAIL = 2_000
/** Islands smaller than this, in m², are left out of the map to draw (never out of the data). */
const MAP_MIN_ISLAND = 5_000_000
/** Steps per axis of the drawn map's coordinates. */
const MAP_QUANTIZATION = 20_000

const ROOT = join(import.meta.dirname, '..')
const OUT_DIR = join(ROOT, 'shared/world')

type Owner = (typeof WORLD)[number] | typeof OUTSIDE
type Shape = Polygon | MultiPolygon
type Collection = FeatureCollection<Shape, { code: Owner }>

/** The source file, from the cache or downloaded, after checking it is exactly the pinned one. */
async function naturalEarth(): Promise<FeatureCollection<Shape, { ADM0_A3: string }>> {
  const cache = join(ROOT, 'node_modules/.cache/world-map', `${NATURAL_EARTH.commit}.geojson`)
  if (!existsSync(cache)) {
    const url = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NATURAL_EARTH.commit}/${NATURAL_EARTH.file}`
    console.log(`Downloading Natural Earth ${NATURAL_EARTH.release}…`)
    const response = await fetch(url)
    if (!response.ok) throw new Error(`${url}: ${response.status}`)
    mkdirSync(dirname(cache), { recursive: true })
    writeFileSync(cache, Buffer.from(await response.arrayBuffer()))
  }
  const bytes = readFileSync(cache)
  const hash = createHash('sha256').update(bytes).digest('hex')
  if (hash !== NATURAL_EARTH.sha256) {
    throw new Error(
      `${cache} is not Natural Earth ${NATURAL_EARTH.release}: remove it and run again`,
    )
  }
  return JSON.parse(bytes.toString('utf8')) as FeatureCollection<Shape, { ADM0_A3: string }>
}

/** Runs mapshaper's commands and gives the one file they write, as JSON. */
async function run<T>(
  commands: string,
  input: Record<string, unknown>,
  output: string,
): Promise<T> {
  const files = await mapshaper.applyCommands(commands, input)
  const file = files[output]
  if (file === undefined) throw new Error(`mapshaper wrote no ${output}`)
  return JSON.parse(typeof file === 'string' ? file : Buffer.from(file).toString('utf8')) as T
}

const collection = (features: Feature<Shape, { code: Owner }>[]): Collection => ({
  type: 'FeatureCollection',
  features,
})

const polygonsOf = (shape: Shape): Position[][][] =>
  shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates

/** The land of every owner in the frame, projected, and the frame [west, south, east, north]. */
async function landOf(): Promise<{ land: Collection; frame: number[] }> {
  const world = new Set<string>(WORLD)
  const source = await naturalEarth()
  const features = source.features.map((feature) => {
    const a3 = feature.properties.ADM0_A3
    const code: Owner = world.has(a3) ? (a3 as Owner) : (MERGED[a3] ?? OUTSIDE)
    return { ...feature, properties: { code } }
  })
  // Russia west of EAST is in the world, the rest of it is outside.
  const russia = { 'ru.json': collection(features.filter((f) => f.properties.code === 'RUS')) }
  const rest = features.filter((f) => f.properties.code !== 'RUS')
  const west = await run<Collection>(
    `-i ru.json -clip bbox=-40,17,${EAST},84 -o w.json`,
    russia,
    'w.json',
  )
  const east = await run<Collection>(
    `-i ru.json -clip bbox=${EAST},17,180,84 -o e.json`,
    russia,
    'e.json',
  )
  const all = collection([
    ...rest,
    ...west.features,
    ...east.features.map((f) => ({ ...f, properties: { code: OUTSIDE } as const })),
  ])
  const dissolve = `-proj ${PROJECTION} -dissolve code copy-fields=code`
  const outside = await run<Collection>(
    `-i all.json -filter "code==='${OUTSIDE}'" -clip bbox=-40,15,80,85 ${dissolve} -o o.json`,
    { 'all.json': all },
    'o.json',
  )
  // The countries' land west of WEST (the Azores) is left out, not drawn as outside.
  const inside = await run<Collection>(
    `-i all.json -filter "code!=='${OUTSIDE}'" -clip bbox=${WEST},15,${EAST},85 ${dissolve} -o i.json`,
    { 'all.json': all },
    'i.json',
  )
  const box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const feature of inside.features) {
    for (const polygon of polygonsOf(feature.geometry)) {
      for (const [x = 0, y = 0] of polygon.flat()) {
        box[0] = Math.min(box[0] ?? x, x)
        box[1] = Math.min(box[1] ?? y, y)
        box[2] = Math.max(box[2] ?? x, x)
        box[3] = Math.max(box[3] ?? y, y)
      }
    }
  }
  const [w = 0, s = 0, e = 0, n = 0] = box
  const frame = [w - MARGIN, s - MARGIN, e + MARGIN, n + MARGIN]
  const [fw, fs, fe, fn] = frame
  const framePolygon = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [fw, fs],
              [fe, fs],
              [fe, fn],
              [fw, fn],
              [fw, fs],
            ],
          ],
        },
      },
    ],
  }
  const land = await run<Collection>(
    `-i i.json o.json combine-files -merge-layers force -clip f.json -dissolve code copy-fields=code -o format=geojson land.json`,
    { 'i.json': inside, 'o.json': outside, 'f.json': framePolygon },
    'land.json',
  )
  return { land, frame }
}

/** The sea each owner claims: the Voronoi cells of points along its coasts, merged per owner. */
async function claimsOf(land: Collection, frame: number[]): Promise<Collection> {
  const coasts = await run<Collection>(
    `-i land.json -simplify interval=${COAST_DETAIL} keep-shapes -o format=geojson s.json`,
    { 'land.json': land },
    's.json',
  )
  const points: [number, number][] = []
  const owners: Owner[] = []
  // Exactly straight rows of points give d3-delaunay slivers, so each point moves up to 25 m, by a
  // fixed sequence; points within 200 m of one already taken are dropped.
  let seed = 12345
  const jitter = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5) * 50
  const seen = new Set<string>()
  for (const feature of coasts.features) {
    for (const ring of polygonsOf(feature.geometry).flat()) {
      for (let i = 0; i + 1 < ring.length; i++) {
        const [x0 = 0, y0 = 0] = ring[i] ?? []
        const [x1 = 0, y1 = 0] = ring[i + 1] ?? []
        const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / COAST_STEP))
        for (let k = 0; k < steps; k++) {
          const x = x0 + ((x1 - x0) * k) / steps
          const y = y0 + ((y1 - y0) * k) / steps
          const key = `${Math.round(x / 200)},${Math.round(y / 200)}`
          if (seen.has(key)) continue
          seen.add(key)
          points.push([x + jitter(), y + jitter()])
          owners.push(feature.properties.code)
        }
      }
    }
  }
  const [w = 0, s = 0, e = 0, n = 0] = frame
  const voronoi = Delaunay.from(points).voronoi([w, s, e, n])
  const cells: Feature<Polygon, { code: Owner }>[] = []
  owners.forEach((code, i) => {
    const cell = voronoi.cellPolygon(i) as [number, number][] | null
    if (cell) {
      cells.push({
        type: 'Feature',
        properties: { code },
        geometry: { type: 'Polygon', coordinates: [cell] },
      })
    }
  })
  console.log(`${points.length} points along the coasts`)
  return run<Collection>(
    `-i cells.json -dissolve code copy-fields=code -o format=geojson claims.json`,
    { 'cells.json': collection(cells) },
    'claims.json',
  )
}

/** Which owners share an edge, from a topology of the shapes (`topojson.neighbors`). */
async function bordersOf(shapes: Collection): Promise<Map<Owner, Set<Owner>>> {
  const topology = await run<Topology<{ x: GeometryCollection<{ code: Owner }> }>>(
    `-i x.json -o format=topojson quantization=100000 x.topo.json`,
    { 'x.json': shapes },
    'x.topo.json',
  )
  const geometries = Object.values(topology.objects)[0]?.geometries ?? []
  const codes = geometries.map((g) => {
    const properties: { code?: Owner } | undefined = g.properties
    const code = properties?.code
    if (code === undefined) throw new Error('a shape without a code')
    return code
  })
  const borders = new Map<Owner, Set<Owner>>()
  neighbors(geometries).forEach((list, i) => {
    borders.set(codes[i] ?? OUTSIDE, new Set(list.map((j) => codes[j] ?? OUTSIDE)))
  })
  return borders
}

/** The area of each owner's land in km² (the projection is equal-area). */
function areasOf(land: Collection): Map<Owner, number> {
  const ring = (points: Position[]) => {
    let sum = 0
    for (let i = 0; i + 1 < points.length; i++) {
      const [x0 = 0, y0 = 0] = points[i] ?? []
      const [x1 = 0, y1 = 0] = points[i + 1] ?? []
      sum += x0 * y1 - x1 * y0
    }
    return Math.abs(sum / 2)
  }
  return new Map(
    land.features.map((feature) => {
      let area = 0
      for (const [outer = [], ...holes] of polygonsOf(feature.geometry)) {
        area += ring(outer) - holes.reduce((sum, hole) => sum + ring(hole), 0)
      }
      return [feature.properties.code, area / 1e6]
    }),
  )
}

/** The countries' module, formatted as the repository's Prettier does. */
async function countriesModule(
  land: Collection,
  territories: Collection,
): Promise<{ source: string; borders: number }> {
  const landBorders = await bordersOf(land)
  const allBorders = await bordersOf(territories)
  const areas = areasOf(land)
  const sorted = (codes: Iterable<Owner>) => [...codes].filter((c) => c !== OUTSIDE).sort()
  let borders = 0
  const rows = [...WORLD].sort().map((code) => {
    const km2 = Math.round(areas.get(code) ?? 0)
    const land = sorted(landBorders.get(code) ?? [])
    const sea = sorted(allBorders.get(code) ?? []).filter((c) => !land.includes(c))
    borders += land.length + sea.length
    return { code, km2, level: levelOf(km2), land, sea }
  })
  const source = `// Made by \`pnpm world-map\` (scripts/world-map.ts) from Natural Earth ${NATURAL_EARTH.release}: don't change it by hand.
import type { Country } from './country.ts'

/** The countries of the world, by ISO 3166 alpha-3 code (and \`KOS\` for Kosovo). */
export const COUNTRY_CODES = ${JSON.stringify(rows.map((r) => r.code))} as const

export type CountryCode = (typeof COUNTRY_CODES)[number]

/** The 47 countries, their land in km², their level and their neighbours over land and over sea. */
export const COUNTRIES: readonly Country[] = ${JSON.stringify(rows)}
`
  const config = await prettier.resolveConfig(join(OUT_DIR, 'countries.ts'))
  return {
    source: await prettier.format(source, { ...config, filepath: join(OUT_DIR, 'countries.ts') }),
    borders: borders / 2,
  }
}

/** The map to draw: `land` and `sea` per owner, simplified, as TopoJSON with the code as `id`. */
async function mapOf(land: Collection, claims: Collection): Promise<string> {
  const topology = await run<Topology>(
    `-i land.json claims.json combine-files ` +
      `-filter-islands min-area=${MAP_MIN_ISLAND} target=land ` +
      `-erase land target=claims + name=sea -drop target=claims ` +
      `-simplify interval=${MAP_DETAIL} keep-shapes target=* ` +
      `-o format=topojson quantization=${MAP_QUANTIZATION} bbox target=* map.topo.json`,
    { 'land.json': land, 'claims.json': claims },
    'map.topo.json',
  )
  for (const object of Object.values(topology.objects)) {
    if (object.type !== 'GeometryCollection') continue
    object.geometries = object.geometries
      .map(({ properties, ...geometry }) => ({
        ...geometry,
        id: (properties as { code: Owner }).code,
      }))
      .sort((a, b) => a.id.localeCompare(b.id))
  }
  return `${JSON.stringify(topology)}\n`
}

const { land, frame } = await landOf()
const claims = await claimsOf(land, frame)
const territories = await run<Collection>(
  `-i claims.json land.json combine-files -erase land target=claims + name=sea ` +
    `-merge-layers target=sea,land force name=all -dissolve2 code copy-fields=code target=all ` +
    `-o target=all format=geojson all.json`,
  { 'claims.json': claims, 'land.json': land },
  'all.json',
)
const countries = await countriesModule(land, territories)
writeFileSync(join(OUT_DIR, 'countries.ts'), countries.source)
const map = await mapOf(land, claims)
writeFileSync(join(OUT_DIR, 'map.topo.json'), map)
const kB = (bytes: number) => `${Math.round(bytes / 1024)} kB`
console.log(
  `${WORLD.length} countries, ${countries.borders} borders; map ${kB(Buffer.byteLength(map))}, ` +
    `${kB(brotliCompressSync(map).length)} with brotli`,
)
