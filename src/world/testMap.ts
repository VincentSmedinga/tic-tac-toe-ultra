import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { MapId } from '../../shared/world/maps.ts'
import { buildGeometry } from './geometry.ts'
import type { MapGeometry, WorldTopology } from './geometry.ts'

const FILES: Readonly<Record<MapId, string>> = {
  europe: 'map.topo.json',
  asia: 'asia-map.topo.json',
  eurasia: 'eurasia-map.topo.json',
}

const built = new Map<MapId, MapGeometry>()

/** A real map of the world, built once for the tests and stories that need its shapes. */
export function realGeometry(id: MapId = 'europe'): MapGeometry {
  let geometry = built.get(id)
  if (!geometry) {
    const file = join(import.meta.dirname, '../../shared/world', FILES[id])
    geometry = buildGeometry(JSON.parse(readFileSync(file, 'utf8')) as WorldTopology)
    built.set(id, geometry)
  }
  return geometry
}
