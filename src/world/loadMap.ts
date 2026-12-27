import asiaUrl from '../../shared/world/asia-map.topo.json?url'
import eurasiaUrl from '../../shared/world/eurasia-map.topo.json?url'
import europeUrl from '../../shared/world/map.topo.json?url'
import type { MapId } from '../../shared/world/maps.ts'
import type { MapGeometry, WorldTopology } from './geometry.ts'

/** The hashed address of each map's drawing, which the service worker keeps with the app's files. */
const URLS: Readonly<Record<MapId, string>> = {
  europe: europeUrl,
  asia: asiaUrl,
  eurasia: eurasiaUrl,
}

/** Gives the drawing of a map: `loadWorldMap`, or another in a test or a story. */
export type LoadMap = (id: MapId) => Promise<MapGeometry>

const loading = new Map<MapId, Promise<MapGeometry>>()

/**
 * A map to draw, fetched and built when the world screen opens: the map's own data file (Europe's
 * about 53 kB with brotli, Asia's 68 kB, Eurasia's about 120 kB) and `topojson-client` with the code that builds the paths
 * are loaded only here, never with the app's main script, and only the map asked for is fetched.
 * Asked again it gives the same map; a failure is forgotten, so that trying again tries again.
 */
export function loadWorldMap(id: MapId = 'europe'): Promise<MapGeometry> {
  const known = loading.get(id)
  if (known) return known
  const load = (async () => {
    const [{ buildGeometry }, response] = await Promise.all([
      import('./geometry.ts'),
      fetch(URLS[id]),
    ])
    if (!response.ok) throw new Error(`the map answered ${response.status}`)
    return buildGeometry((await response.json()) as WorldTopology)
  })().catch((error: unknown) => {
    loading.delete(id)
    throw error
  })
  loading.set(id, load)
  return load
}
