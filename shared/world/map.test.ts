import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { GeometryCollection, Topology } from 'topojson-specification'
import { describe, expect, it } from 'vitest'
import { COUNTRY_CODES } from './countries.ts'
import { OUTSIDE } from './country.ts'

const map = JSON.parse(
  readFileSync(new URL('./map.topo.json', import.meta.url), 'utf8'),
) as Topology<{ land: GeometryCollection; sea: GeometryCollection }>

describe('the map (made by scripts/world-map.ts)', () => {
  it('has the land of every country and of the land outside the world, and nothing else', () => {
    const ids = map.objects.land.geometries.map((g) => g.id)
    expect(ids).toEqual([...COUNTRY_CODES, OUTSIDE].sort())
    for (const shape of map.objects.land.geometries) {
      expect(['Polygon', 'MultiPolygon'], String(shape.id)).toContain(shape.type)
      expect('arcs' in shape && shape.arcs.length, String(shape.id)).toBeGreaterThan(0)
    }
  })

  it('has sea only of countries of the world and of the land outside it', () => {
    const known = new Set<unknown>([...COUNTRY_CODES, OUTSIDE])
    const ids = map.objects.sea.geometries.map((g) => g.id)
    expect(ids.filter((id) => !known.has(id))).toEqual([])
    expect(ids).toContain(OUTSIDE)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('is never imported statically, so it stays out of the main script', () => {
    const root = join(import.meta.dirname, '../..')
    const sources = ['src', 'shared', 'server'].flatMap((dir) =>
      readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
        .filter((file) => /\.tsx?$/.test(file))
        .map((file) => join(dir, file)),
    )
    // `import map from './map.topo.json'` puts the map in the script that imports it; a lazy
    // `import()`, or `fetch` of the address that `import url from './map.topo.json?url'` gives, doesn't.
    const staticImport =
      /^\s*(?:import|export)\s(?:[^;()'"]*?\bfrom\s*)?['"][^'"]*map\.topo\.json['"]/m
    expect(
      sources.filter((file) => staticImport.test(readFileSync(join(root, file), 'utf8'))),
    ).toEqual([])
  })
})
