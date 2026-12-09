import { DurableObject } from 'cloudflare:workers'
import type { GameSummary, GamesPage, OwnStats, Stats, StoredGame } from '../shared/protocol.ts'
import type { WorldList, WorldSummary } from '../shared/world-protocol.ts'
import { computeOwnStats, computeStats } from '../shared/stats.ts'
import { ArchiveStore } from './archive-store.ts'
import type { NewGame, Owner } from './archive-store.ts'
import type { Env } from './env.ts'

/** The name of the one archive: every finished game of every room is kept in it. */
export const ARCHIVE_NAME = 'games'

/**
 * The finished games of all rooms, in the SQLite storage of one Durable Object, which outlives the
 * rooms (a room is deleted a day after its last move). One object is plenty for a family game: it
 * holds about 10 GB, and a game is a few hundred bytes. The queries are in archive-store.ts.
 */
export class Archive extends DurableObject<Env> {
  private readonly store: ArchiveStore

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.store = new ArchiveStore(ctx.storage.sql)
  }

  /**
   * Keeps a finished game, as it ended at `finishedAt` (not when it got here: a save can be tried
   * again later); the tokens of its `owners` are stored as hashes.
   */
  async save(game: NewGame, finishedAt: number): Promise<void> {
    const owners = await Promise.all(
      game.owners.map(async (owner) =>
        typeof owner === 'string'
          ? hashToken(owner)
          : { ...owner, token: await hashToken(owner.token) },
      ),
    )
    this.store.save({ ...game, owners }, finishedAt)
  }

  /**
   * Keeps a battle of a world, whose owners hold the SHA-256 of their token already: a world keeps
   * no token itself (`server/world.ts`).
   */
  saveHashed(game: NewGame, finishedAt: number): void {
    this.store.save(game, finishedAt)
  }

  /**
   * Keeps what a card of a world shows, as the world is at `changedAt`, and who plays in it: the
   * world hands over the SHA-256 of each player's token, never a token (`server/world.ts`).
   */
  saveWorld(summary: WorldSummary, changedAt: number, owners: Owner[]): void {
    this.store.saveWorld(summary, changedAt, owners)
  }

  /** The worlds of the browser with this token, the one changed last first. */
  async listWorlds(token: string): Promise<WorldList> {
    return { worlds: this.store.listWorlds(await hashToken(token)) }
  }

  get(id: string): StoredGame | null {
    return this.store.get(id)
  }

  /** Notes that a room was made, so that the statistics can say how many there were. */
  roomMade(id: string, madeAt: number, seats: number): void {
    this.store.roomMade(id, madeAt, seats)
  }

  /**
   * The statistics of every game that is kept, worked out now: a family never plays enough games to
   * make this slow, and the numbers can always be rebuilt from the games (see shared/stats.ts).
   */
  stats(): Stats {
    return computeStats(this.store.all(), Date.now(), this.store.roomCounts())
  }

  /** The games of the browser with this token, counted: how many it played, won, lost and drew. */
  async ownStats(token: string): Promise<OwnStats> {
    return computeOwnStats(this.store.ownGames(await hashToken(token)))
  }

  /** The newest games of the rooms of a house, by the id the house gave its rooms. */
  houseGames(houseId: string): GameSummary[] {
    return this.store.houseList(houseId)
  }

  /** The games of the browser with this token, newest first (see `ArchiveStore.list`). */
  async list(token: string, limit: number, before?: string): Promise<GamesPage> {
    return this.store.list(await hashToken(token), limit, before)
  }
}

/** SHA-256 of a token as hex: what is stored of a player, so the archive holds nothing to log in with. */
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
