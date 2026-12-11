import { DurableObject } from 'cloudflare:workers'
import type { Move } from '../shared/game/index.ts'
import type { CountryCode } from '../shared/world/rules.ts'
import type { FieldSettings } from '../shared/room.ts'
import type { NewWorld, SharedWorld } from '../shared/world-protocol.ts'
import { ARCHIVE_NAME, hashToken } from './archive.ts'
import { ArchiveQueue, SummaryQueue } from './archive-queue.ts'
import type { Pending, PendingSummary } from './archive-queue.ts'
import type { Env } from './env.ts'
import { newGameId } from './game-id.ts'
import { newRoomCode } from './room-code.ts'
import type { HouseSeat } from './room-logic.ts'
import type { RoomReport } from './room-session.ts'
import { WorldSession } from './world-session.ts'
import type { WorldData } from './world-session.ts'

const DATA_KEY = 'world'
const PENDING_KEY = 'pending-archive'
const SUMMARY_KEY = 'pending-summary'
const WAKE_KEY = 'wake-at'
/** A battle the archive couldn't keep is tried again after this long, as a room does. */
const RETRY_AFTER_MS = 30 * 1000
/** How often a new room code is tried before giving up, as a house does. */
const CREATE_ATTEMPTS = 10

/** What a socket remembers about itself while the world sleeps: whether it joined, and whose it is. */
interface Attachment {
  id: string
  joined: boolean
  player: string | null
}

/**
 * One world (docs/architecture/world.md): its state, the hashed tokens of its players and its
 * battles going on, in storage (SQLite), the battles and the summary the archive hasn't confirmed
 * yet, and the sockets of who has it open, on the WebSocket Hibernation API. A world is never
 * deleted. What happens on a request is in world-session.ts; this class only connects it to
 * Cloudflare. The Worker calls the methods below, each with the token from the request; a room
 * calls `createTogether` and `roomReport`.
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

  /**
   * What a card of this world shows in Spellen, while the archive hasn't confirmed it yet: only the
   * newest one, in this world's storage.
   */
  private readonly summaries = new SummaryQueue({
    read: () => this.ctx.storage.kv.get<PendingSummary>(SUMMARY_KEY) ?? null,
    write: (pending) => {
      if (pending === null) this.ctx.storage.kv.delete(SUMMARY_KEY)
      else this.ctx.storage.kv.put(SUMMARY_KEY, pending)
    },
    save: ({ summary, changedAt, owners }) =>
      this.env.ARCHIVE.getByName(ARCHIVE_NAME).saveWorld(summary, changedAt, owners),
  })

  /** Answers once the archive was asked to list the new world, so that Spellen shows it at once. */
  async create(id: string, token: string, settings: NewWorld) {
    const made = await this.session().create(id, token, settings)
    await this.keepSummary()
    return made
  }

  /** Makes a world shared by the players of a room (#159). */
  async createTogether(id: string, settings: SharedWorld) {
    const made = await this.session().createTogether(id, settings)
    await this.keepSummary()
    return made
  }

  /** A room this world made for a battle between two players says how it ended. Called by the room. */
  roomReport(room: string, report: RoomReport): void {
    this.session().report(room, report)
  }

  view(token: string | null) {
    return this.session().view(token)
  }

  attack(token: string, country: CountryCode, helper?: CountryCode | null) {
    return this.session().attack(token, country, helper)
  }

  nameSquire(token: string, country: CountryCode) {
    return this.session().nameSquire(token, country)
  }

  handIn(token: string, attack: string, moves: Move[]) {
    return this.session().handIn(token, attack, moves)
  }

  override fetch(request: Request): Response {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected a WebSocket', { status: 426 })
    }
    if (this.ctx.storage.kv.get(DATA_KEY) === undefined) {
      return new Response('No such world', { status: 404 })
    }
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({
      id: crypto.randomUUID(),
      joined: false,
      player: null,
    } satisfies Attachment)
    return new Response(null, { status: 101, webSocket: client })
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    await this.session().message(attachmentOf(ws).id, message)
  }

  override webSocketClose(ws: WebSocket, code: number, reason: string): void {
    // Answer the close, or the socket stays half open until the runtime gives up on it.
    ws.close(code === 1005 ? 1000 : code, reason)
    this.session().closed()
  }

  override webSocketError(): void {
    this.session().closed()
  }

  /**
   * Runs for two reasons: something in the world is due (`WorldSession.wake`, at the time
   * `nextWake` gave: a challenge's minute, an attacker away for a minute, an answered challenge
   * still without a room, a battle in a room that lapses), and a battle or a summary the archive
   * couldn't keep is tried again.
   */
  override async alarm(): Promise<void> {
    this.session().wake()
    await Promise.all([this.keepGames(), this.keepSummary()])
  }

  private async keepGames(): Promise<void> {
    await this.queue.flush()
    this.schedule()
  }

  private async keepSummary(): Promise<void> {
    await this.summaries.flush()
    this.schedule()
  }

  /**
   * The next alarm: the earliest of the session's next wake and, while a battle or the summary
   * waits for the archive, its retry.
   */
  private schedule(): void {
    const waiting = this.queue.size() > 0 || this.summaries.waiting()
    const times = [
      this.ctx.storage.kv.get<number>(WAKE_KEY),
      waiting ? Date.now() + RETRY_AFTER_MS : undefined,
    ].filter((at): at is number => at !== undefined)
    if (times.length === 0) void this.ctx.storage.deleteAlarm()
    else void this.ctx.storage.setAlarm(Math.min(...times))
  }

  /** Makes a room for a battle between two players, with a code that is free. */
  private async makeRoom(field: FieldSettings, seats: HouseSeat[]): Promise<string | null> {
    const world = this.ctx.storage.kv.get<WorldData>(DATA_KEY)?.id
    if (world === undefined) return null
    try {
      for (let attempt = 0; attempt < CREATE_ATTEMPTS; attempt++) {
        const code = newRoomCode()
        if (await this.env.ROOM.getByName(code).createForWorld(code, field, seats, world)) {
          return code
        }
      }
    } catch (error) {
      console.error('could not make a room for a battle of the world', error)
    }
    return null
  }

  private session(): WorldSession {
    const sockets = () => this.ctx.getWebSockets()
    const find = (id: string) => sockets().find((ws) => attachmentOf(ws).id === id)
    return new WorldSession({
      sockets: () =>
        sockets().map((ws) => ({ ...attachmentOf(ws), open: ws.readyState === WebSocket.OPEN })),
      attach: (id, player) => {
        find(id)?.serializeAttachment({ id, joined: true, player } satisfies Attachment)
      },
      send: (id, message) => {
        find(id)?.send(JSON.stringify(message))
      },
      close: (id, code, reason) => {
        find(id)?.close(code, reason)
      },
      wakeAt: (at) => {
        if (at === null) this.ctx.storage.kv.delete(WAKE_KEY)
        else this.ctx.storage.kv.put(WAKE_KEY, at)
        this.schedule()
      },
      makeRoom: (field, seats) => this.makeRoom(field, seats),
      load: () => this.ctx.storage.kv.get<WorldData>(DATA_KEY) ?? null,
      save: (data) => {
        this.ctx.storage.kv.put(DATA_KEY, data)
      },
      now: () => Date.now(),
      hash: hashToken,
      newId: newGameId,
      summarise: (summary, owners) => {
        // Written to storage first, so it survives a failed call; the alarm tries again.
        this.summaries.put(summary, Date.now(), owners)
        this.ctx.waitUntil(this.keepSummary())
      },
      archive: async (id, game) => {
        // Written to storage first, so the battle survives a failed call; the answer waits for one
        // try, so that the game can mostly be watched again at once.
        this.queue.add(id, game, Date.now())
        await this.keepGames()
      },
    })
  }
}

function attachmentOf(ws: WebSocket): Attachment {
  return ws.deserializeAttachment() as Attachment
}
