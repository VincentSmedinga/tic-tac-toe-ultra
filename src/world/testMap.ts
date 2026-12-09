import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildGeometry } from './geometry.ts'
import type { MapGeometry, WorldTopology } from './geometry.ts'

let built: MapGeometry | undefined

/** The real map of the world, built once for the tests and stories that need its shapes. */
export function realGeometry(): MapGeometry {
  built ??= buildGeometry(
    JSON.parse(
      readFileSync(join(import.meta.dirname, '../../shared/world/map.topo.json'), 'utf8'),
    ) as WorldTopology,
  )
  return built
}
