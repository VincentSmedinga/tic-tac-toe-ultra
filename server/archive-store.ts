import { gamesCursorSchema, storedGameSchema } from '../shared/protocol.ts'
import type { GamesPage, GameSummary, StoredGame } from '../shared/protocol.ts'
import { worldSummarySchema } from '../shared/world-protocol.ts'
import type { ListedWorld, WorldSummary } from '../shared/world-protocol.ts'
import type { OwnGame, RoomCounts } from '../shared/stats.ts'

/** The part of Durable Object SQL storage the store uses, so it can run on any SQLite in tests. */
export interface Sql {
  exec(query: string, ...bindings: (string | number)[]): { toArray(): Record<string, unknown>[] }
}

/**
 * A person who sat at a game: their token (from a room; a hash in the store, never sent back out)
 * and the id of the player they were. A bot is a player without an owner.
 */
export interface Owner {
  token: string
  player: string
}

/** A game to keep, as the room hands it over; the store adds the time. */
export type NewGame = Omit<StoredGame, 'finishedAt'> & {
  /**
   * Who sat at the game. A plain token is how a room handed an owner over before bots, in the order
   * of the players: a game that waited in a room's queue then may still come in like that.
   */
  owners: readonly (Owner | string)[]
  /**
   * Which room it was played in, to count the rounds of a room. Kept next to the game and not in
   * it, so it is never sent back out; a game from before this has none.
   */
  roomId?: string
  /**
   * Which world it was a battle of: kept next to the game like `roomId`, never in it. A game of a
   * world is shown in its world, so the list of games leaves it out.
   */
  worldId?: string
  /**
   * Which house the room it was played in was made by: kept next to the game like `roomId`, never in
   * it, so that a house can list its games.
   */
  houseId?: string
}

/** How many games of a house are listed: the newest ones. */
export const HOUSE_GAMES = 20

/** How many worlds a browser is told about at most: the ones changed last. */
export const MAX_WORLDS = 100

/**
 * Where finished games are kept: one table of games, as JSON (a game is its config plus its moves,
 * which the engine reads back), and one table of who sat at them, by the hash of their token, so a
 * browser can find "its" games again without a token ever being stored or sent back.
 */
export class ArchiveStore {
  private readonly sql: Sql

  constructor(sql: Sql) {
    this.sql = sql
    sql.exec(`CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY,
      finished_at INTEGER NOT NULL,
      data TEXT NOT NULL
    )`)
    // A table from before rooms were counted, or before worlds or houses, has no column for them:
    // add them, once.
    for (const column of ['room_id', 'world_id', 'house_id']) {
      try {
        sql.exec(`ALTER TABLE games ADD COLUMN ${column} TEXT`)
      } catch (error) {
        if (!/duplicate column/i.test(String(error))) throw error
      }
    }
    sql.exec('CREATE INDEX IF NOT EXISTS games_by_house ON games (house_id, finished_at DESC)')
    sql.exec(`CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      made_at INTEGER NOT NULL,
      seats INTEGER NOT NULL
    )`)
    sql.exec(`CREATE TABLE IF NOT EXISTS players (
      owner TEXT NOT NULL,
      game_id TEXT NOT NULL,
      finished_at INTEGER NOT NULL,
      PRIMARY KEY (owner, game_id)
    )`)
    // Which player of the game each browser was, to know whether it won: added later, so rows from
    // before have none and the game counts for them, but not as a win or a loss.
    try {
      sql.exec('ALTER TABLE players ADD COLUMN player_id TEXT')
    } catch (error) {
      if (!/duplicate column/i.test(String(error))) throw error
    }
    sql.exec('CREATE INDEX IF NOT EXISTS players_by_time ON players (owner, finished_at DESC)')
    // The worlds, each as the summary its world handed over last, and who plays in them, by the
    // hash of their token: how a browser finds its worlds again without asking every world.
    sql.exec(`CREATE TABLE IF NOT EXISTS worlds (
      id TEXT PRIMARY KEY,
      changed_at INTEGER NOT NULL,
      data TEXT NOT NULL
    )`)
    sql.exec(`CREATE TABLE IF NOT EXISTS world_players (
      owner TEXT NOT NULL,
      world_id TEXT NOT NULL,
      player_id TEXT NOT NULL,
      PRIMARY KEY (owner, world_id)
    )`)
  }

  /**
   * Keeps the summary of a world as it is at `changedAt`, in place of the one kept before, and who
   * plays in it (`owners`: the hash of each token with the player it is). A summary older than the
   * one that is kept changes nothing, so a late or repeated call is harmless.
   */
  saveWorld(summary: WorldSummary, changedAt: number, owners: readonly Owner[]): void {
    this.sql.exec(
      `INSERT INTO worlds (id, changed_at, data) VALUES (?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET changed_at = excluded.changed_at, data = excluded.data
       WHERE excluded.changed_at >= worlds.changed_at`,
      summary.id,
      changedAt,
      JSON.stringify(summary),
    )
    for (const { token, player } of owners) {
      this.sql.exec(
        'INSERT OR IGNORE INTO world_players (owner, world_id, player_id) VALUES (?, ?, ?)',
        token,
        summary.id,
        player,
      )
    }
  }

  /**
   * The worlds this browser plays in, the one changed last first, each with the player it is; at
   * most `MAX_WORLDS`. A summary that can't be read any more is left out.
   */
  listWorlds(owner: string): ListedWorld[] {
    return this.sql
      .exec(
        `SELECT w.data, w.changed_at, p.player_id FROM world_players p
         JOIN worlds w ON w.id = p.world_id
         WHERE p.owner = ? ORDER BY w.changed_at DESC, w.id DESC LIMIT ?`,
        owner,
        MAX_WORLDS,
      )
      .toArray()
      .flatMap(({ data, changed_at: changedAt, player_id: you }) => {
        const summary = typeof data === 'string' ? parseWorld(data) : null
        return summary && typeof you === 'string'
          ? [{ ...summary, you, changedAt: Number(changedAt) }]
          : []
      })
  }

  /** Keeps a game. Keeping the same id again changes nothing, so a repeated call is harmless. */
  save({ owners, roomId, worldId, houseId, ...game }: NewGame, finishedAt: number): void {
    const stored: StoredGame = { ...game, finishedAt }
    const columns: [string, string | number][] = [
      ['id', stored.id],
      ['finished_at', finishedAt],
      ['data', JSON.stringify(stored)],
      ...(roomId === undefined ? [] : [['room_id', roomId] as [string, string]]),
      ...(worldId === undefined ? [] : [['world_id', worldId] as [string, string]]),
      ...(houseId === undefined ? [] : [['house_id', houseId] as [string, string]]),
    ]
    this.sql.exec(
      `INSERT OR IGNORE INTO games (${columns.map(([name]) => name).join(', ')})
       VALUES (${columns.map(() => '?').join(', ')})`,
      ...columns.map(([, value]) => value),
    )
    const seen = new Set<string>()
    for (const { token, player } of ownersOf(owners, game.players)) {
      if (seen.has(token)) continue
      seen.add(token)
      this.sql.exec(
        player === undefined
          ? 'INSERT OR IGNORE INTO players (owner, game_id, finished_at) VALUES (?, ?, ?)'
          : 'INSERT OR IGNORE INTO players (owner, game_id, finished_at, player_id) VALUES (?, ?, ?, ?)',
        ...(player === undefined
          ? [token, stored.id, finishedAt]
          : [token, stored.id, finishedAt, player]),
      )
    }
  }

  /** Notes that a room was made. Noting the same room again changes nothing. */
  roomMade(id: string, madeAt: number, seats: number): void {
    this.sql.exec(
      'INSERT OR IGNORE INTO rooms (id, made_at, seats) VALUES (?, ?, ?)',
      id,
      madeAt,
      seats,
    )
  }

  /** How many rooms were made and how many rounds each room with a finished game has. */
  roomCounts(): RoomCounts {
    const [made] = this.sql.exec('SELECT COUNT(*) AS n FROM rooms').toArray()
    const rounds = this.sql
      .exec('SELECT COUNT(*) AS n FROM games WHERE room_id IS NOT NULL GROUP BY room_id')
      .toArray()
    return {
      made: Number(made?.n ?? 0),
      rounds: rounds.map(({ n }) => Number(n)),
    }
  }

  /**
   * A stored game, with the world it was a battle of when it was one; null when there is none with
   * this id (or it can't be read any more).
   */
  get(id: string): StoredGame | null {
    const [row] = this.sql.exec('SELECT data, world_id FROM games WHERE id = ?', id).toArray()
    const game = typeof row?.data === 'string' ? parseGame(row.data) : null
    // The battle of a world says which world, so that its page can lead there.
    return game && typeof row?.world_id === 'string' ? { ...game, worldId: row.world_id } : game
  }

  /** Every game that is kept, oldest first; a game that can't be read any more is left out. */
  all(): StoredGame[] {
    return this.sql
      .exec('SELECT data FROM games ORDER BY finished_at, id')
      .toArray()
      .flatMap(({ data }) => {
        const game = typeof data === 'string' ? parseGame(data) : null
        return game ? [game] : []
      })
  }

  /** Every game this browser sat at, with the player it was in each (null when that isn't known). */
  ownGames(owner: string): OwnGame[] {
    return this.sql
      .exec(
        `SELECT g.data, p.player_id FROM players p JOIN games g ON g.id = p.game_id
         WHERE p.owner = ? ORDER BY p.finished_at, p.game_id`,
        owner,
      )
      .toArray()
      .flatMap(({ data, player_id: player }) => {
        const game = typeof data === 'string' ? parseGame(data) : null
        return game ? [{ game, player: typeof player === 'string' ? player : null }] : []
      })
  }

  /** The newest games played in the rooms of a house, newest first, at most `HOUSE_GAMES`. */
  houseList(houseId: string): GameSummary[] {
    return this.sql
      .exec(
        'SELECT data FROM games WHERE house_id = ? ORDER BY finished_at DESC, id DESC LIMIT ?',
        houseId,
        HOUSE_GAMES,
      )
      .toArray()
      .flatMap(({ data }) => {
        const game = typeof data === 'string' ? parseGame(data) : null
        return game ? [summaryOf(game)] : []
      })
  }

  /**
   * The games these players sat at, newest first, `limit` at a time, without the battles of a
   * world, which are shown in their world. `before` is the `next` of the page before: the list goes
   * on after that game, even when new games have been played since.
   */
  list(owner: string, limit: number, before?: string): GamesPage {
    const cursor = before === undefined ? null : parseCursor(before)
    const rows = this.sql
      .exec(
        `SELECT g.data FROM players p JOIN games g ON g.id = p.game_id
         WHERE p.owner = ? AND g.world_id IS NULL${cursor ? ' AND (p.finished_at < ? OR (p.finished_at = ? AND p.game_id < ?))' : ''}
         ORDER BY p.finished_at DESC, p.game_id DESC LIMIT ?`,
        ...(cursor
          ? [owner, cursor.finishedAt, cursor.finishedAt, cursor.id, limit + 1]
          : [owner, limit + 1]),
      )
      .toArray()
    const games = rows.flatMap(({ data }) => {
      const game = typeof data === 'string' ? parseGame(data) : null
      return game ? [summaryOf(game)] : []
    })
    const page = games.slice(0, limit)
    const last = page.at(-1)
    return rows.length > limit && last
      ? { games: page, next: `${last.finishedAt.toString()}.${last.id}` }
      : { games: page }
  }
}

/**
 * Each owner with the player they were, by id: a player that is no person of the game (a bot, or an
 * id the game doesn't have) gives no player. A plain token of the time before bots is the player at
 * its position, when there are as many owners as players.
 */
function ownersOf(
  owners: readonly (Owner | string)[],
  players: StoredGame['players'],
): { token: string; player: string | undefined }[] {
  const people = new Set(players.flatMap(({ id, ai }) => (ai === undefined ? [id] : [])))
  const aligned = owners.length === players.length
  return owners.map((owner, index) => {
    const { token, player } =
      typeof owner === 'string'
        ? { token: owner, player: aligned ? players[index]?.id : undefined }
        : owner
    return { token, player: player !== undefined && people.has(player) ? player : undefined }
  })
}

/** A game as it was stored; null when what is in storage is no game (broken JSON, wrong shape). */
function parseGame(data: string): StoredGame | null {
  let json: unknown
  try {
    json = JSON.parse(data)
  } catch {
    return null
  }
  const parsed = storedGameSchema.safeParse(json)
  return parsed.success ? parsed.data : null
}

/** The summary of a world as it was stored; null when what is in storage is none. */
function parseWorld(data: string): WorldSummary | null {
  let json: unknown
  try {
    json = JSON.parse(data)
  } catch {
    return null
  }
  const parsed = worldSummarySchema.safeParse(json)
  return parsed.success ? parsed.data : null
}

function parseCursor(cursor: string): { finishedAt: number; id: string } | null {
  if (!gamesCursorSchema.safeParse(cursor).success) return null
  const [finishedAt = '', id = ''] = cursor.split('.')
  return { finishedAt: Number(finishedAt), id }
}

function summaryOf(game: StoredGame): GameSummary {
  const { id, finishedAt, players, result, config, moves } = game
  return {
    id,
    finishedAt,
    players,
    result,
    width: config.width,
    height: config.height,
    ...(config.outline === undefined ? {} : { outline: config.outline }),
    moves: moves.length,
  }
}
