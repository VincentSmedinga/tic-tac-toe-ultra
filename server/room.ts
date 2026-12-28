import { DurableObject } from 'cloudflare:workers'
import { parseClientMessage } from '../shared/protocol.ts'
import type { ServerMessage } from '../shared/protocol.ts'
import { ARCHIVE_NAME, hashToken } from './archive.ts'
import { ArchiveQueue } from './archive-queue.ts'
import type { Pending } from './archive-queue.ts'
import type { FieldSettings } from '../shared/room.ts'
import type { MapId } from '../shared/world/maps.ts'
import type { SharedWorld } from '../shared/world-protocol.ts'
import type { Env } from './env.ts'
import { newGameId } from './game-id.ts'
import { EXPIRES_AFTER_MS, mayGo } from './room-expiry.ts'
import {
  awayUntil,
  invitationUntil,
  newHouseLobbyRoom,
  newHouseRoom,
  newLobbyRoom,
  newRoom,
  newToHouseRoom,
  newWorldRoom,
  seatCountOf,
  upgradeRoom,
} from './room-logic.ts'
import type { HouseRoomSeat, HouseSeat, RoomState } from './room-logic.ts'
import { CLOSE_ROOM_FULL, RoomSession } from './room-session.ts'
import type { Host } from './room-session.ts'

const ROOM_KEY = 'room'
const CODE_KEY = 'code'
const ROOM_ID_KEY = 'room-id'
const TOUCHED_KEY = 'touched'
const PENDING_KEY = 'pending-archive'
const REMOVE_KEY = 'remove'
/** The id the archive knows the house of this room by, if a house made it. */
const HOUSE_ID_KEY = 'house-id'
/** How often a new id is tried for the world of a room before giving up, as the Worker does. */
const CREATE_ATTEMPTS = 10
/** A game the archive couldn't keep is tried again after this long. */
const RETRY_AFTER_MS = 30 * 1000

/** What a socket remembers about itself while the room sleeps. */
interface Attachment {
  id: string
  token: string | null
}

/**
 * One room of the game: the state in storage (SQLite), the players' sockets on the WebSocket
 * Hibernation API, so that a room where nobody moves costs nothing. The rules are in room-logic.ts
 * and what happens on a message in room-session.ts; this class only connects them to Cloudflare.
 */
export class Room extends DurableObject<Env> {
  /** The finished games the archive hasn't confirmed yet; they live in this room's storage. */
  private readonly queue = new ArchiveQueue({
    read: () => this.ctx.storage.kv.get<Pending[]>(PENDING_KEY) ?? [],
    write: (pending) => {
      if (pending.length > 0) this.ctx.storage.kv.put(PENDING_KEY, pending)
      else this.ctx.storage.kv.delete(PENDING_KEY)
    },
    save: ({ id, finishedAt, game }) => {
      const roomId = this.ctx.storage.kv.get<string>(ROOM_ID_KEY)
      const houseId = this.ctx.storage.kv.get<string>(HOUSE_ID_KEY)
      const worldId = this.ctx.storage.kv.get<RoomState>(ROOM_KEY)?.world
      const archive = this.env.ARCHIVE.getByName(ARCHIVE_NAME)
      const kept = {
        id,
        ...(roomId === undefined ? {} : { roomId }),
        ...(houseId === undefined ? {} : { houseId }),
        ...game,
      }
      // A world's room seats its players by the hash of their token, as the world keeps them.
      return worldId === undefined
        ? archive.save(kept, finishedAt)
        : archive.saveHashed({ ...kept, worldId }, finishedAt)
    },
    saved: (id) => {
      this.session().archived(id)
    },
  })

  /**
   * Makes the room with this code, for a game or for a world its people play together (`world`:
   * the map it is played on) or with the eraser and the bomb (`tools`);
   * false when it already exists. Called by the Worker. The room
   * gets an id of its own (the code is used again once a room is gone), which the archive uses to
   * count the rooms and the rounds of each.
   */
  async create(
    code: string,
    field: FieldSettings,
    seats: number,
    world?: MapId,
    tools?: true,
    easier?: true,
  ): Promise<boolean> {
    return this.make(
      code,
      world === undefined
        ? newRoom(field, seats, tools)
        : newLobbyRoom(field, seats, world, easier),
    )
  }

  /**
   * Makes the room with this code for a house (`house` is its code), with every seat taken by the
   * people who said yes to an invitation and the bots that play along after them; false when it already exists. With `world` the room is
   * the lobby of a world they play together, on that map. Called by the house, which also gives the id the
   * archive knows it by (`houseId`), kept next to every game of the room.
   */
  async createForHouse(
    code: string,
    field: FieldSettings,
    seats: HouseRoomSeat[],
    house: string,
    world?: MapId,
    houseId?: string,
    tools?: true,
    easier?: true,
  ): Promise<boolean> {
    // A world is for people: the countries are its bots.
    const people = seats.filter((seat): seat is HouseSeat => !('ai' in seat))
    const made = await this.make(
      code,
      world === undefined
        ? newHouseRoom(field, seats, house, tools)
        : newHouseLobbyRoom(field, people, house, world, easier),
    )
    if (made && houseId !== undefined) this.ctx.storage.kv.put(HOUSE_ID_KEY, houseId)
    return made
  }

  /**
   * Makes the room with this code for a battle between two players of a world (`world` is its id),
   * the attacker first; the seats hold the SHA-256 of each one's token, as the world keeps it, so
   * the room hashes the token a player joins with. False when the code is taken. Called by the world.
   */
  async createForWorld(
    code: string,
    field: FieldSettings,
    seats: HouseSeat[],
    world: string,
  ): Promise<boolean> {
    return this.make(code, newWorldRoom(field, seats, world, Date.now()))
  }

  private async make(code: string, room: RoomState): Promise<boolean> {
    if (this.exists()) return false
    const roomId = newGameId()
    this.ctx.storage.kv.put(CODE_KEY, code)
    this.ctx.storage.kv.put(ROOM_ID_KEY, roomId)
    this.ctx.storage.kv.put(ROOM_KEY, room)
    this.touch()
    try {
      await this.env.ARCHIVE.getByName(ARCHIVE_NAME).roomMade(roomId, Date.now(), seatCountOf(room))
    } catch (error) {
      // Only a count is lost: the room works without it.
      console.error('could not note the new room in the archive', error)
    }
    return true
  }

  exists(): boolean {
    return this.ctx.storage.kv.get(CODE_KEY) !== undefined
  }

  override fetch(request: Request): Response {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected a WebSocket', { status: 426 })
    }
    if (!this.exists()) return new Response('No such room', { status: 404 })

    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    const attachment: Attachment = { id: crypto.randomUUID(), token: null }
    server.serializeAttachment(attachment)
    return new Response(null, { status: 101, webSocket: client })
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (!(await this.mayCome(message))) {
      // As full as a room is to anybody else who has no seat in it.
      ws.send(JSON.stringify({ type: 'error', error: 'room-full' } satisfies ServerMessage))
      ws.close(CLOSE_ROOM_FULL, 'room-full')
      return
    }
    await this.session().message(attachmentOf(ws).id, await this.withHashedToken(message))
  }

  /**
   * Somebody new to a room of a house watches only when the house knows their browser: the family's
   * names are not for whoever guesses a room's four letters (docs/plan.md, House). A house that is
   * gone or doesn't answer knows nobody.
   */
  private async mayCome(raw: string | ArrayBuffer): Promise<boolean> {
    const room = this.ctx.storage.kv.get<RoomState>(ROOM_KEY)
    if (room?.house === undefined) return true
    const message = parseClientMessage(raw)
    if (message?.type !== 'join' || !newToHouseRoom(room, message.token)) return true
    try {
      return await this.env.HOUSE.getByName(room.house).knows(message.token)
    } catch (error) {
      console.error('could not ask the house who it knows', error)
      return false
    }
  }

  /**
   * In a world's room a player is seated by the hash of their token (the world keeps no token), so
   * the token of a `join` is hashed before the session reads it; anything else is left as it is.
   */
  private async withHashedToken(raw: string | ArrayBuffer): Promise<string | ArrayBuffer> {
    if (this.ctx.storage.kv.get<RoomState>(ROOM_KEY)?.world === undefined) return raw
    const message = parseClientMessage(raw)
    if (message?.type !== 'join') return raw
    return JSON.stringify({ ...message, token: await hashToken(message.token) })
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
   * Runs for four reasons: a bot whose pause is over plays its move, the invitation of a guest runs
   * out, a game the archive couldn't keep is tried again, and a room that nobody has touched for a day, or that everybody has left,
   * is deleted. The room is kept for as long as a game is waiting for the archive, so that a game is
   * never lost with the room.
   */
  override async alarm(): Promise<void> {
    this.session().wake()
    await this.queue.flush()
    const standing = {
      queued: this.queue.size(),
      connected: this.ctx.getWebSockets().some((ws) => ws.readyState === WebSocket.OPEN),
      asked: this.ctx.storage.kv.get(REMOVE_KEY) === true,
      idleMs: Date.now() - (this.ctx.storage.kv.get<number>(TOUCHED_KEY) ?? 0),
    }
    if (mayGo(standing)) await this.ctx.storage.deleteAll()
    // Someone is still connected: the room is in use, so its day starts again.
    else if (standing.connected && standing.queued === 0) this.touch()
    else this.schedule()
  }

  private touch(): void {
    this.ctx.storage.kv.put(TOUCHED_KEY, Date.now())
    this.schedule()
  }

  /**
   * The next alarm, the earliest of five: when a bot plays, when a player of a world's battle has
   * been away for a minute, when the invitation of a guest runs out, soon when a game is waiting for
   * the archive, else when the room expires.
   */
  private schedule(): void {
    const later =
      this.queue.size() > 0
        ? Date.now() + RETRY_AFTER_MS
        : (this.ctx.storage.kv.get<number>(TOUCHED_KEY) ?? Date.now()) + EXPIRES_AFTER_MS
    const room = this.ctx.storage.kv.get<RoomState>(ROOM_KEY)
    const soon = [
      room?.botAt,
      room === undefined ? undefined : awayUntil(room),
      room === undefined ? undefined : invitationUntil(room),
    ].filter((at): at is number => at !== undefined)
    void this.ctx.storage.setAlarm(Math.min(later, ...soon))
  }

  /**
   * Makes the world of a room for a world, with an id that is free; null when it can't be made,
   * which the one who started it is told.
   */
  private async makeWorld(settings: SharedWorld): Promise<string | null> {
    try {
      for (let attempt = 0; attempt < CREATE_ATTEMPTS; attempt++) {
        const id = newGameId()
        const made = await this.env.WORLD.getByName(id).createTogether(id, settings)
        if (made.ok) return id
        if (made.error !== 'taken') return null
      }
    } catch (error) {
      console.error('could not make the world of the room', error)
    }
    return null
  }

  private async keepGames(): Promise<void> {
    await this.queue.flush()
    this.schedule()
  }

  private session(): RoomSession {
    const sockets = () => this.ctx.getWebSockets()
    const find = (id: string) => sockets().find((ws) => attachmentOf(ws).id === id)
    const host: Host = {
      code: String(this.ctx.storage.kv.get(CODE_KEY) ?? ''),
      load: () => {
        const room = this.ctx.storage.kv.get<RoomState>(ROOM_KEY)
        return room ? upgradeRoom(room) : null
      },
      save: (room) => {
        this.ctx.storage.kv.put(ROOM_KEY, room)
      },
      sockets: () =>
        sockets().map((ws) => ({
          id: attachmentOf(ws).id,
          token: attachmentOf(ws).token,
          open: ws.readyState === WebSocket.OPEN,
        })),
      attach: (id, token) => {
        const ws = find(id)
        if (ws) ws.serializeAttachment({ id, token } satisfies Attachment)
      },
      send: (id, message) => {
        find(id)?.send(JSON.stringify(message))
      },
      close: (id, code, reason) => {
        find(id)?.close(code, reason)
      },
      touch: () => {
        this.touch()
      },
      now: () => Date.now(),
      random: () => Math.random(),
      remove: () => {
        this.ctx.storage.kv.put(REMOVE_KEY, true)
        void this.ctx.storage.setAlarm(Date.now())
      },
      newGameId,
      makeWorld: (settings) => this.makeWorld(settings),
      archive: (id, game) => {
        // Written to storage first, so the game survives a failed call, a sleep and a rematch; the
        // players hear the id once the archive has it (see `archived` in room-session.ts).
        this.queue.add(id, game, Date.now())
        this.ctx.waitUntil(this.keepGames())
      },
      report: (report) => {
        const room = this.ctx.storage.kv.get<RoomState>(ROOM_KEY)
        const code = String(this.ctx.storage.kv.get(CODE_KEY) ?? '')
        if (room?.world !== undefined) {
          const tell = this.env.WORLD.getByName(room.world)
            .roomReport(code, report)
            .catch((error: unknown) => {
              console.error('could not tell the world how the battle ended', error)
            })
          this.ctx.waitUntil(tell)
          return
        }
        if (room?.house === undefined) return
        // Only what the house shows is lost when it can't be told: the game goes on.
        const tell = this.env.HOUSE.getByName(room.house)
          .roomReport(code, report)
          .catch((error: unknown) => {
            console.error('could not tell the house about the round', error)
          })
        this.ctx.waitUntil(tell)
      },
    }
    return new RoomSession(host)
  }
}

function attachmentOf(ws: WebSocket): Attachment {
  return ws.deserializeAttachment() as Attachment
}
