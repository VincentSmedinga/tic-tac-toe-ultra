/**
 * The maps of the world mode: `node scripts/world-map.ts` (or `pnpm world-map`) writes, for each
 * map (Europe, Asia and Eurasia), its countries' module in `shared/world/` (the countries, their land, level
 * and neighbours) and its map to draw (their land and sea and the land outside the map).
 *
 * It downloads one pinned release of Natural Earth (public domain) into `node_modules/.cache/`,
 * checks it, and builds everything from it in a few seconds; the same input gives the same files.
 * Each map is one `MapConfig`; the method is the same for every map. The decisions behind it are in
 * docs/plan.md, World; how it works, and the rules the tests check, in docs/architecture/world.md.
 *
 * 1. The countries of Natural Earth's Dutch point-of-view file, with the small ones merged into
 *    their neighbour (`merged`), far islands left out, and everything else in the frame as the land
 *    outside the map (`OUT`). Projected to Lambert azimuthal equal-area, so areas are true.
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
import { basename, dirname, join } from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import prettier from 'prettier'
import { neighbors } from 'topojson-client'
import type { Feature, FeatureCollection, MultiPolygon, Polygon, Position } from 'geojson'
import type { GeometryCollection, Topology } from 'topojson-specification'
import {
  ASIA_LEVELS,
  EURASIA_LEVELS,
  EUROPE_LEVELS,
  levelOf,
  OUTSIDE,
} from '../shared/world/country.ts'
import type { Levels } from '../shared/world/country.ts'
import type { MapId } from '../shared/world/maps.ts'

/** The maps this script builds: the ones a world is played on, and Eurasia, which isn't one yet. */
type BuiltMapId = MapId | 'eurasia'

/** Natural Earth 1:10m admin 0, of release v5.1.2 (2022-05-13), each file pinned by its SHA-256. */
const NATURAL_EARTH = {
  release: 'v5.1.2',
  commit: 'f1890d9f152c896d250a77557a5751a93d494776',
  /** The Dutch point of view: the one every map is made from. */
  dutch: {
    file: 'geojson/ne_10m_admin_0_countries_nld.geojson',
    sha256: '9a8327cdff482625ffdb17b982203e23f90ef97a4265becc3c98dc66c145539f',
  },
  /** The default (de facto) view: only for the Golan Heights, which the Dutch file leaves out. */
  default: {
    file: 'geojson/ne_10m_admin_0_countries.geojson',
    sha256: '239eec57ac17f100a11e2536cffc56752c318b50ae765b0918ff7aab4ce8f255',
  },
} as const

type SourceFile = (typeof NATURAL_EARTH)['dutch' | 'default']
/** [west, south, east, north] in degrees, or in metres once projected. */
type Box = readonly [number, number, number, number]

/** Everything that makes one map; the method (the sea, the neighbours, the detail) is shared. */
interface MapConfig {
  readonly id: BuiltMapId
  /** Its countries, by ISO 3166 alpha-3, after `renamed`. */
  readonly countries: readonly string[]
  /** Natural Earth's code where it isn't the ISO code. */
  readonly renamed: Readonly<Record<string, string>>
  /** What Natural Earth draws on its own and the map counts as part of a neighbour. */
  readonly merged: Readonly<Record<string, string>>
  /** What Natural Earth draws on its own and the map leaves out altogether, drawn as sea. */
  readonly leftOut: readonly string[]
  /** Islands of a country left out, drawn as sea: its polygons that lie wholly inside the box. */
  readonly islandsLeftOut: readonly { readonly code: string; readonly box: Box }[]
  /** A country split at a meridian: the part west of `east` is in the map, the rest outside. */
  readonly split?: { readonly code: string; readonly east: number }
  /**
   * For a map whose land crosses 180°, the longitude it begins at: a polygon that lies west of it
   * is moved 360° east, so Chukotka and Alaska are whole (the data cuts them at 180°), and then
   * everything is turned by the projection's central longitude, so that no longitude passes 180°
   * (mapshaper drops what does). The projection is the same one, only its centre is 0° east.
   */
  readonly shiftBelow?: number
  /** The Golan Heights, cut from the default file, go to this country. */
  readonly golan?: string
  /** Snap the countries' vertices together on import (in degrees), so the Golan shares its edges. */
  readonly snap?: number
  /** The countries' land is clipped to this, and what falls off is left out (the Azores). */
  readonly clip?: Box
  /** The land outside the map is clipped to this before it is projected. */
  readonly outside: Box
  /** The centre of the Lambert azimuthal equal-area projection: [longitude, latitude]. */
  readonly centre: readonly [number, number]
  readonly levels: Levels
  /** The countries' module, in `shared/world/`, and the names it exports. */
  readonly module: {
    readonly file: string
    readonly codes: string
    readonly type: string
    readonly countries: string
    readonly codesDoc: string
    readonly countriesDoc: string
  }
  /** The map to draw, in `shared/world/`. */
  readonly map: string
}

/** Europe and North Africa: 47 countries from Iceland to Turkey and from Morocco to the Urals. */
// prettier-ignore
const EUROPE: MapConfig = {
  id: 'europe',
  countries: [
    'ALB', 'AUT', 'BEL', 'BGR', 'BIH', 'BLR', 'CHE', 'CYP', 'CZE', 'DEU', 'DNK', 'DZA',
    'EGY', 'ESP', 'EST', 'FIN', 'FRA', 'GBR', 'GRC', 'HRV', 'HUN', 'IRL', 'ISL', 'ITA',
    'KOS', 'LBY', 'LTU', 'LUX', 'LVA', 'MAR', 'MDA', 'MKD', 'MLT', 'MNE', 'NLD', 'NOR',
    'POL', 'PRT', 'ROU', 'RUS', 'SRB', 'SVK', 'SVN', 'SWE', 'TUN', 'TUR', 'UKR',
  ],
  // Kosovo has no ISO code and keeps Natural Earth's `KOS`.
  renamed: {},
  merged: {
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
  },
  leftOut: [],
  islandsLeftOut: [],
  split: { code: 'RUS', east: 60 },
  // From 25° W (without the Azores) to 60° E (Russia cut there).
  clip: [-25, 15, 60, 85],
  outside: [-40, 15, 80, 85],
  centre: [10, 52],
  levels: EUROPE_LEVELS,
  module: {
    file: 'countries.ts',
    codes: 'COUNTRY_CODES',
    type: 'CountryCode',
    countries: 'COUNTRIES',
    codesDoc: 'The countries of the world, by ISO 3166 alpha-3 code (and `KOS` for Kosovo).',
    countriesDoc:
      'The 47 countries, their land in km², their level and their neighbours over land and over sea.',
  },
  map: 'map.topo.json',
}

/** Asia: 48 countries from Turkey and the Caucasus to Japan and Timor-Leste, without Russia. */
// prettier-ignore
const ASIA: MapConfig = {
  id: 'asia',
  countries: [
    'AFG', 'ARE', 'ARM', 'AZE', 'BGD', 'BHR', 'BRN', 'BTN', 'CHN', 'CYP', 'GEO', 'IDN',
    'IND', 'IRN', 'IRQ', 'ISR', 'JOR', 'JPN', 'KAZ', 'KGZ', 'KHM', 'KOR', 'KWT', 'LAO',
    'LBN', 'LKA', 'MMR', 'MNG', 'MYS', 'NPL', 'OMN', 'PAK', 'PHL', 'PRK', 'PSE', 'QAT',
    'SAU', 'SGP', 'SYR', 'THA', 'TJK', 'TKM', 'TLS', 'TUR', 'TWN', 'UZB', 'VNM', 'YEM',
  ],
  renamed: { PSX: 'PSE' }, // Palestine
  merged: {
    HKG: 'CHN', // Hong Kong
    MAC: 'CHN', // Macau
    CYN: 'CYP', // Northern Cyprus
    CNM: 'CYP', // the UN buffer zone
    ESB: 'CYP', // Dhekelia, a British base
    WSB: 'CYP', // Akrotiri, a British base
  },
  leftOut: [
    'MDV', // the Maldives
    'IOT', // Chagos
    'IOA', // Christmas Island and the Cocos Islands
    'PGA', // the Spratly Islands
    'SCR', // Scarborough Reef
  ],
  // Japan's Ogasawara and Volcano Islands and Minamitorishima, far out in the Pacific.
  islandsLeftOut: [{ code: 'JPN', box: [132, 0, 180, 30] }],
  golan: 'SYR',
  snap: 0.0001,
  outside: [0, -30, 175, 70],
  centre: [86, 30],
  levels: ASIA_LEVELS,
  module: {
    file: 'asia-countries.ts',
    codes: 'ASIA_COUNTRY_CODES',
    type: 'AsiaCountryCode',
    countries: 'ASIA_COUNTRIES',
    codesDoc: 'The countries of Asia, by ISO 3166 alpha-3 code.',
    countriesDoc:
      'The 48 countries of Asia, their land in km², their level and their neighbours over land and over sea.',
  },
  map: 'asia-map.topo.json',
}

/**
 * Eurasia: the 93 countries of Europe and Asia together, Russia whole (Chukotka east of 180° too),
 * from the Atlantic to Japan and from Iceland and Svalbard to Timor-Leste. What either map leaves
 * out stays out; what is left in the frame is `OUT`.
 */
// prettier-ignore
const EURASIA: MapConfig = {
  id: 'eurasia',
  countries: [
    'AFG', 'ALB', 'ARE', 'ARM', 'AUT', 'AZE', 'BEL', 'BGD', 'BGR', 'BHR', 'BIH', 'BLR',
    'BRN', 'BTN', 'CHE', 'CHN', 'CYP', 'CZE', 'DEU', 'DNK', 'DZA', 'EGY', 'ESP', 'EST',
    'FIN', 'FRA', 'GBR', 'GEO', 'GRC', 'HRV', 'HUN', 'IDN', 'IND', 'IRL', 'IRN', 'IRQ',
    'ISL', 'ISR', 'ITA', 'JOR', 'JPN', 'KAZ', 'KGZ', 'KHM', 'KOR', 'KOS', 'KWT', 'LAO',
    'LBN', 'LBY', 'LKA', 'LTU', 'LUX', 'LVA', 'MAR', 'MDA', 'MKD', 'MLT', 'MMR', 'MNE',
    'MNG', 'MYS', 'NLD', 'NOR', 'NPL', 'OMN', 'PAK', 'PHL', 'POL', 'PRK', 'PRT', 'PSE',
    'QAT', 'ROU', 'RUS', 'SAU', 'SGP', 'SRB', 'SVK', 'SVN', 'SWE', 'SYR', 'THA', 'TJK',
    'TKM', 'TLS', 'TUN', 'TUR', 'TWN', 'UKR', 'UZB', 'VNM', 'YEM',
  ],
  renamed: { PSX: 'PSE' }, // Palestine
  merged: {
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
    HKG: 'CHN', // Hong Kong
    MAC: 'CHN', // Macau
    CYN: 'CYP', // Northern Cyprus
    CNM: 'CYP', // the UN buffer zone
    ESB: 'CYP', // Dhekelia, a British base
    WSB: 'CYP', // Akrotiri, a British base
    SAH: 'MAR', // Western Sahara
  },
  // What Asia leaves out.
  leftOut: [
    'MDV', // the Maldives
    'IOT', // Chagos
    'IOA', // Christmas Island and the Cocos Islands
    'PGA', // the Spratly Islands
    'SCR', // Scarborough Reef
  ],
  // What Europe leaves out by its clip (west of 25° W, south of 15° N), and Japan's far islands.
  islandsLeftOut: [
    { code: 'PRT', box: [-32, 36, -24, 40] }, // the Azores
    { code: 'FRA', box: [-62, 0, -50, 20] }, // French Guiana, Guadeloupe and Martinique
    { code: 'FRA', box: [40, -25, 60, -10] }, // Réunion and Mayotte
    { code: 'NLD', box: [-70, 10, -60, 20] }, // the Caribbean Netherlands
    { code: 'NOR', box: [0, -60, 10, -50] }, // Bouvet Island
    { code: 'JPN', box: [132, 0, 180, 30] },
  ],
  golan: 'SYR',
  snap: 0.0001,
  shiftBelow: -150,
  outside: [-60, -45, 225, 89],
  centre: [80, 45],
  levels: EURASIA_LEVELS,
  module: {
    file: 'eurasia-countries.ts',
    codes: 'EURASIA_COUNTRY_CODES',
    type: 'EurasiaCountryCode',
    countries: 'EURASIA_COUNTRIES',
    codesDoc: 'The countries of Eurasia, by ISO 3166 alpha-3 code (and `KOS` for Kosovo).',
    countriesDoc:
      'The 93 countries of Eurasia, their land in km², their level and their neighbours over land and over sea.',
  },
  map: 'eurasia-map.topo.json',
}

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

/** A country's code, or `OUT` for the land outside the map. */
type Owner = string
type Shape = Polygon | MultiPolygon
type Collection = FeatureCollection<Shape, { code: Owner }>
type Source = FeatureCollection<Shape, { ADM0_A3: string }>

/** A file of Natural Earth, from the cache or downloaded, after checking it is the pinned one. */
async function naturalEarth({ file, sha256 }: SourceFile): Promise<Source> {
  const cache = join(ROOT, 'node_modules/.cache/world-map', NATURAL_EARTH.commit, basename(file))
  if (!existsSync(cache)) {
    const url = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NATURAL_EARTH.commit}/${file}`
    console.log(`Downloading ${basename(file)} of Natural Earth ${NATURAL_EARTH.release}…`)
    const response = await fetch(url)
    if (!response.ok) throw new Error(`${url}: ${response.status}`)
    mkdirSync(dirname(cache), { recursive: true })
    writeFileSync(cache, Buffer.from(await response.arrayBuffer()))
  }
  const bytes = readFileSync(cache)
  const hash = createHash('sha256').update(bytes).digest('hex')
  if (hash !== sha256) {
    throw new Error(
      `${cache} is not Natural Earth ${NATURAL_EARTH.release}: remove it and run again`,
    )
  }
  return JSON.parse(bytes.toString('utf8')) as Source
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

/** A shape turned for a map that crosses 180° (see `shiftBelow`): its longitudes as degrees east of `turn`. */
function turned(shape: Shape, below: number, turn: number): Shape {
  const coordinates = polygonsOf(shape).map((polygon) => {
    const east = polygon[0]?.some(([x = 0]) => x < below) ? 360 : 0
    return polygon.map((ring) => ring.map(([x = 0, ...rest]) => [x + east - turn, ...rest]))
  })
  return { type: 'MultiPolygon', coordinates }
}

/** Whether a polygon's outer ring lies wholly inside the box, in degrees. */
const within = ([outer = []]: Position[][], [w, s, e, n]: Box): boolean =>
  outer.every(([x = 0, y = 0]) => x >= w && x <= e && y >= s && y <= n)

/**
 * The Golan Heights, which the Dutch file leaves in no country: Israel of the default file, less
 * the Dutch file's Israel and the countries around it; slivers under 5 km² along the lines go.
 */
async function golanOf(dutch: Source, code: Owner): Promise<Feature<Shape, { code: Owner }>[]> {
  const around = new Set(['ISR', 'LBN', 'SYR', 'PSX', 'JOR'])
  const israel = (await naturalEarth(NATURAL_EARTH.default)).features.filter(
    (f) => f.properties.ADM0_A3 === 'ISR',
  )
  // Without attributes, mapshaper writes the dissolved shape as a GeometryCollection.
  const golan = await run<{ geometries: Shape[] }>(
    `-i a.json -erase b.json -proj +proj=laea +lat_0=33 +lon_0=36 -explode ` +
      `-each 'km2=this.area/1e6' -filter 'km2>5' -proj wgs84 -dissolve -o format=geojson g.json`,
    {
      'a.json': { type: 'FeatureCollection', features: israel },
      'b.json': {
        type: 'FeatureCollection',
        features: dutch.features.filter((f) => around.has(f.properties.ADM0_A3)),
      },
    },
    'g.json',
  )
  if (golan.geometries.length === 0) throw new Error('no Golan Heights in the default file')
  return golan.geometries.map((geometry) => ({ type: 'Feature', geometry, properties: { code } }))
}

/** The land of every owner in the frame, projected, and the frame [west, south, east, north]. */
async function landOf(config: MapConfig): Promise<{ land: Collection; frame: number[] }> {
  const world = new Set<string>(config.countries)
  const leftOut = new Set<string>(config.leftOut)
  const source = await naturalEarth(NATURAL_EARTH.dutch)
  const features: Feature<Shape, { code: Owner }>[] = []
  const [centreLon, centreLat] = config.centre
  // A map that crosses 180° is turned as the last step of each feature, and its Golan with it.
  const turn = (shape: Shape): Shape =>
    config.shiftBelow === undefined ? shape : turned(shape, config.shiftBelow, centreLon)
  for (const feature of source.features) {
    const a3 = feature.properties.ADM0_A3
    if (leftOut.has(a3)) continue
    const iso = config.renamed[a3] ?? a3
    const code: Owner = world.has(iso) ? iso : (config.merged[a3] ?? OUTSIDE)
    const islands = config.islandsLeftOut.filter((rule) => rule.code === code)
    const kept = polygonsOf(feature.geometry).filter((p) => !islands.some((r) => within(p, r.box)))
    const geometry: Shape =
      islands.length === 0 ? feature.geometry : { type: 'MultiPolygon', coordinates: kept }
    features.push({ ...feature, geometry: turn(geometry), properties: { code } })
  }
  let all = collection(features)
  // A country split at a meridian: west of it in the map, the rest outside.
  if (config.split) {
    const { code: split, east: cut } = config.split
    const input = { 'ru.json': collection(features.filter((f) => f.properties.code === split)) }
    const rest = features.filter((f) => f.properties.code !== split)
    const west = await run<Collection>(
      `-i ru.json -clip bbox=-40,17,${cut},84 -o w.json`,
      input,
      'w.json',
    )
    const east = await run<Collection>(
      `-i ru.json -clip bbox=${cut},17,180,84 -o e.json`,
      input,
      'e.json',
    )
    all = collection([
      ...rest,
      ...west.features,
      ...east.features.map((f) => ({ ...f, properties: { code: OUTSIDE } })),
    ])
  }
  if (config.golan) {
    const golan = await golanOf(source, config.golan)
    all.features.push(...golan.map((f) => ({ ...f, geometry: turn(f.geometry) })))
  }
  const lon0 = config.shiftBelow === undefined ? centreLon : 0
  const projection = `+proj=laea +lat_0=${centreLat} +lon_0=${lon0} +x_0=0 +y_0=0 +ellps=GRS80 +units=m`
  // The box of the land outside is in degrees too, so it is turned with the land.
  const [ow, os, oe, on] = config.outside
  const turnedBox = config.shiftBelow === undefined ? 0 : centreLon
  const outsideBox = [ow - turnedBox, os, oe - turnedBox, on]
  const dissolve = `-proj ${projection} -dissolve code copy-fields=code`
  const outside = await run<Collection>(
    `-i all.json -filter "code==='${OUTSIDE}'" -clip bbox=${outsideBox.join(',')} ${dissolve} -o o.json`,
    { 'all.json': all },
    'o.json',
  )
  // The countries' land outside `clip` (the Azores) is left out, not drawn as outside.
  const snap = config.snap ? ` snap snap-interval=${config.snap}` : ''
  const clip = config.clip ? ` -clip bbox=${config.clip.join(',')}` : ''
  const inside = await run<Collection>(
    `-i all.json${snap} -filter "code!=='${OUTSIDE}'"${clip} ${dissolve} -o i.json`,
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
  config: MapConfig,
  land: Collection,
  territories: Collection,
): Promise<{ source: string; borders: number }> {
  const landBorders = await bordersOf(land)
  const allBorders = await bordersOf(territories)
  const areas = areasOf(land)
  const sorted = (codes: Iterable<Owner>) => [...codes].filter((c) => c !== OUTSIDE).sort()
  let borders = 0
  const rows = [...config.countries].sort().map((code) => {
    const km2 = Math.round(areas.get(code) ?? 0)
    if (km2 === 0) throw new Error(`${code} has no land in the ${config.id} map`)
    const land = sorted(landBorders.get(code) ?? [])
    const sea = sorted(allBorders.get(code) ?? []).filter((c) => !land.includes(c))
    borders += land.length + sea.length
    return { code, km2, level: levelOf(km2, config.levels), land, sea }
  })
  const { file, codes, type, countries, codesDoc, countriesDoc } = config.module
  const country = type === 'CountryCode' ? 'Country' : `Country<${type}>`
  const source = `// Made by \`pnpm world-map\` (scripts/world-map.ts) from Natural Earth ${NATURAL_EARTH.release}: don't change it by hand.
import type { Country } from './country.ts'

/** ${codesDoc} */
export const ${codes} = ${JSON.stringify(rows.map((r) => r.code))} as const

export type ${type} = (typeof ${codes})[number]

/** ${countriesDoc} */
export const ${countries}: readonly ${country}[] = ${JSON.stringify(rows)}
`
  const prettierConfig = await prettier.resolveConfig(join(OUT_DIR, file))
  return {
    source: await prettier.format(source, { ...prettierConfig, filepath: join(OUT_DIR, file) }),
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

const kB = (bytes: number) => `${Math.round(bytes / 1024)} kB`

for (const config of [EUROPE, ASIA, EURASIA]) {
  const { land, frame } = await landOf(config)
  const claims = await claimsOf(land, frame)
  const territories = await run<Collection>(
    `-i claims.json land.json combine-files -erase land target=claims + name=sea ` +
      `-merge-layers target=sea,land force name=all -dissolve2 code copy-fields=code target=all ` +
      `-o target=all format=geojson all.json`,
    { 'claims.json': claims, 'land.json': land },
    'all.json',
  )
  const countries = await countriesModule(config, land, territories)
  writeFileSync(join(OUT_DIR, config.module.file), countries.source)
  const map = await mapOf(land, claims)
  writeFileSync(join(OUT_DIR, config.map), map)
  const [w = 0, s = 0, e = 0, n = 0] = frame
  console.log(
    `${config.id}: ${config.countries.length} countries, ${countries.borders} borders; ` +
      `frame ${Math.round((e - w) / 1000)} × ${Math.round((n - s) / 1000)} km; ` +
      `map ${kB(Buffer.byteLength(map))}, ${kB(brotliCompressSync(map).length)} with brotli`,
  )
}
