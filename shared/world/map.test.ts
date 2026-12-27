import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { GeometryCollection, Topology } from 'topojson-specification'
import { describe, expect, it } from 'vitest'
import { ASIA_COUNTRY_CODES } from './asia-countries.ts'
import { COUNTRY_CODES } from './countries.ts'
import { OUTSIDE } from './country.ts'
import { EURASIA } from './eurasia.ts'
import { EURASIA_COUNTRY_CODES } from './eurasia-countries.ts'
import { WORLD_MAPS } from './maps.ts'
import type { MapId } from './maps.ts'

/** Each map's drawing, the codes of its module and the map the rules take. */
const MAPS: Record<
  MapId,
  { file: string; codes: readonly string[]; rules: (typeof WORLD_MAPS)[MapId] }
> = {
  europe: { file: 'map.topo.json', codes: COUNTRY_CODES, rules: WORLD_MAPS.europe },
  asia: { file: 'asia-map.topo.json', codes: ASIA_COUNTRY_CODES, rules: WORLD_MAPS.asia },
  eurasia: {
    file: 'eurasia-map.topo.json',
    codes: EURASIA_COUNTRY_CODES,
    rules: WORLD_MAPS.eurasia,
  },
}

describe.each(Object.keys(MAPS) as (keyof typeof MAPS)[])(
  'the map of %s (made by scripts/world-map.ts)',
  (id) => {
    const { file, codes, rules } = MAPS[id]
    const map = JSON.parse(
      readFileSync(new URL(`./${file}`, import.meta.url), 'utf8'),
    ) as Topology<{
      land: GeometryCollection
      sea: GeometryCollection
    }>

    it('has the land of every country and of the land outside the map, and nothing else', () => {
      const ids = map.objects.land.geometries.map((g) => g.id)
      expect(ids).toEqual([...codes, OUTSIDE].sort())
      for (const shape of map.objects.land.geometries) {
        expect(['Polygon', 'MultiPolygon'], String(shape.id)).toContain(shape.type)
        expect('arcs' in shape && shape.arcs.length, String(shape.id)).toBeGreaterThan(0)
      }
    })

    it('has sea only of countries of the map and of the land outside it', () => {
      const known = new Set<unknown>([...codes, OUTSIDE])
      const ids = map.objects.sea.geometries.map((g) => g.id)
      expect(ids.filter((id) => !known.has(id))).toEqual([])
      expect(ids).toContain(OUTSIDE)
      expect(new Set(ids).size).toBe(ids.length)
    })

    it('is the map the rules play on, with the same countries', () => {
      expect(rules.map((c) => c.code)).toEqual([...codes])
    })
  },
)

describe('the maps', () => {
  it('are three, and Eurasia is the one made of the 93 countries of the other two', () => {
    expect(Object.keys(WORLD_MAPS)).toEqual(['europe', 'asia', 'eurasia'])
    expect(WORLD_MAPS.eurasia).toBe(EURASIA)
  })

  it('are never imported statically, so they stay out of the main script', () => {
    const root = join(import.meta.dirname, '../..')
    const sources = ['src', 'shared', 'server'].flatMap((dir) =>
      readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
        .filter((file) => /\.tsx?$/.test(file))
        .map((file) => join(dir, file)),
    )
    // `import map from './map.topo.json'` puts the map in the script that imports it; a lazy
    // `import()`, or `fetch` of the address that `import url from './map.topo.json?url'` gives, doesn't.
    // The pattern covers every map: `map.topo.json`, `asia-map.topo.json` and `eurasia-map.topo.json`.
    const staticImport =
      /^\s*(?:import|export)\s(?:[^;()'"]*?\bfrom\s*)?['"][^'"]*map\.topo\.json['"]/m
    for (const { file } of Object.values(MAPS)) {
      expect(staticImport.test(`import map from './${file}'`), file).toBe(true)
      expect(staticImport.test(`import url from './${file}?url'`), file).toBe(false)
    }
    expect(
      sources.filter((file) => staticImport.test(readFileSync(join(root, file), 'utf8'))),
    ).toEqual([])
  })
})
