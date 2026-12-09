import mapUrl from '../../shared/world/map.topo.json?url'
import type { MapGeometry, WorldTopology } from './geometry.ts'

let loading: Promise<MapGeometry> | undefined

/**
 * The map to draw, fetched and built when the world screen opens: the data file (about 53 kB with
 * brotli, which the service worker keeps with the app's other files) and `topojson-client` with
 * the code that builds the paths are loaded only here, never with the app's main script. Asked
 * again it gives the same map; a failure is forgotten, so that trying again tries again.
 */
export function loadWorldMap(): Promise<MapGeometry> {
  loading ??= (async () => {
    const [{ buildGeometry }, response] = await Promise.all([
      import('./geometry.ts'),
      fetch(mapUrl),
    ])
    if (!response.ok) throw new Error(`the map answered ${response.status}`)
    return buildGeometry((await response.json()) as WorldTopology)
  })().catch((error: unknown) => {
    loading = undefined
    throw error
  })
  return loading
}
