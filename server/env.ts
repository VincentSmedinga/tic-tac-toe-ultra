import type { Archive } from './archive.ts'
import type { House } from './house.ts'
import type { Room } from './room.ts'
import type { World } from './world.ts'

/** The bindings of the Worker, as set in cloudflare.config.ts. */
export interface Env {
  ROOM: DurableObjectNamespace<Room>
  ARCHIVE: DurableObjectNamespace<Archive>
  HOUSE: DurableObjectNamespace<House>
  WORLD: DurableObjectNamespace<World>
  /** The files of the build (`pnpm build`): the app and its pictures. */
  ASSETS: Fetcher
}
