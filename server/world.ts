import { DurableObject } from 'cloudflare:workers'
import type { Move } from '../shared/game/index.ts'
import type { CountryCode } from '../shared/world/rules.ts'
import type { NewWorld } from '../shared/world-protocol.ts'
import { ARCHIVE_NAME, hashToken } from './archive.ts'
import { ArchiveQueue } from './archive-queue.ts'
import type { Pending } from './archive-queue.ts'
import type { Env } from './env.ts'
import { newGameId } from './game-id.ts'
import { WorldSession } from './world-session.ts'
import type { WorldData } from './world-session.ts'

const DATA_KEY = 'world'
const PENDING_KEY = 'pending-archive'
/** A battle the archive couldn't keep is tried again after this long, as a room does. */
const RETRY_AFTER_MS = 30 * 1000

/**
 * One world (docs/architecture/world.md): its state, the hashed tokens of its players and its
 * attacks going on, in storage (SQLite), and the battles the archive hasn't confirmed yet. A world is
 * never deleted. What happens on a request is in world-session.ts; this class only connects it to
 * Cloudflare. The Worker calls the methods below, each with the token from the request.
 */
export class World extends DurableObject<Env> {
  /** The battles the archive hasn't confirmed yet; they live in this world's storage. */
  private readonly queue = new ArchiveQueue({
    read: () => this.ctx.storage.kv.get<Pending[]>(PENDING_KEY) ?? [],
    write: (pending) => {
      if (pending.length > 0) this.ctx.storage.kv.put(PENDING_KEY, pending)
      else this.ctx.storage.kv.delete(PENDING_KEY)
    },
    save: ({ id, finishedAt, game }) => {
      const worldId = this.ctx.storage.kv.get<WorldData>(DATA_KEY)?.id
      return this.env.ARCHIVE.getByName(ARCHIVE_NAME).saveHashed(
        { id, ...(worldId === undefined ? {} : { worldId }), ...game },
        finishedAt,
      )
    },
    saved: () => undefined,
  })

  create(id: string, token: string, settings: NewWorld) {
    return this.session().create(id, token, settings)
  }

  view(token: string | null) {
    return this.session().view(token)
  }

  attack(token: string, country: CountryCode) {
    return this.session().attack(token, country)
  }

  handIn(token: string, attack: string, moves: Move[]) {
    return this.session().handIn(token, attack, moves)
  }

  /** Tries again to keep the battles that are waiting for the archive. */
  override async alarm(): Promise<void> {
    await this.keepGames()
  }

  private async keepGames(): Promise<void> {
    await this.queue.flush()
    if (this.queue.size() > 0) await this.ctx.storage.setAlarm(Date.now() + RETRY_AFTER_MS)
  }

  private session(): WorldSession {
    return new WorldSession({
      load: () => this.ctx.storage.kv.get<WorldData>(DATA_KEY) ?? null,
      save: (data) => {
        this.ctx.storage.kv.put(DATA_KEY, data)
      },
      now: () => Date.now(),
      hash: hashToken,
      newId: newGameId,
      archive: async (id, game) => {
        // Written to storage first, so the battle survives a failed call; the answer waits for one
        // try, so that the game can mostly be watched again at once.
        this.queue.add(id, game, Date.now())
        await this.keepGames()
      },
    })
  }
}
