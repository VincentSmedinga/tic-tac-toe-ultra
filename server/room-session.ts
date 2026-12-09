import { botPause } from '../shared/bots.ts'
import { parseClientMessage } from '../shared/protocol.ts'
import type { ErrorCode, ServerMessage } from '../shared/protocol.ts'
import type { SharedWorld } from '../shared/world-protocol.ts'
import {
  addBot,
  awayLoser,
  botToMove,
  changeBot,
  choose,
  chooseCountry,
  fieldOf,
  finishedGame,
  isBot,
  isOver,
  join,
  leave,
  loseAway,
  play,
  playBot,
  playingTokens,
  presentCount,
  rematch,
  removeBot,
  sharedWorldOf,
  startGame,
  stateFor,
  withAway,
  worldFailed,
  worldMade,
} from './room-logic.ts'
import type { Change, Finished, RoomState } from './room-logic.ts'

/**
 * What a room made by a house or a world tells it about its rounds: a round started (a rematch)
 * with these people, or the round is over, won by a player (a shape) or drawn (`winner` null), with
 * the id its game is kept under (`gameId`; none for a world's battle lost by being away).
 */
export type RoomReport =
  | { kind: 'started'; round: number; playing: string[] }
  | { kind: 'over'; round: number; winner: string | null; gameId?: string }
  /** The lobby of a world made by a house has made the world, with this id: its people are free again. */
  | { kind: 'world'; world: string }

/** What a room needs from Cloudflare, so that the session below can be tested without it. */
export interface Host {
  /** The code of the room, as players type it. */
  code: string
  /** The saved state; null when the room doesn't exist (any more). */
  load(): RoomState | null
  save(room: RoomState): void
  /** Every socket there is, in any state; `token` is null until its player has joined. */
  sockets(): { id: string; token: string | null; open: boolean }[]
  /** Remember whose socket this is, also after the room has slept. */
  attach(id: string, token: string): void
  send(id: string, message: ServerMessage): void
  close(id: string, code: number, reason: string): void
  /** Something happened: a room that nobody touches for a day goes away. */
  touch(): void
  /** The time now, in milliseconds since 1970. */
  now(): number
  /** A number in [0, 1): the chance in a bot's move and in its pause. */
  random(): number
  /** A fresh, unguessable id for a game that is about to be kept. */
  newGameId(): string
  /**
   * Keep a finished game, under this id, for good: it outlives the room. Must not throw. When the
   * archive has it, the host tells the session with `archived`; until then the id stays secret.
   */
  archive(id: string, game: Finished): void
  /**
   * Everybody has left: the room can go as soon as no game waits for the archive. The host asks
   * for its alarm at once; nothing is deleted from the session itself.
   */
  remove(): void
  /**
   * Tells the house or the world this room was made by about a round; nothing when it has neither.
   * Must not throw.
   */
  report(report: RoomReport): void
  /**
   * Makes the world a room for a world hands its people to (`World.createTogether`); its id, or
   * null when it couldn't be made. Must not throw.
   */
  makeWorld(settings: SharedWorld): Promise<string | null>
}

/** WebSocket close codes in the range for applications. */
export const CLOSE_REPLACED = 4001
export const CLOSE_UNKNOWN_ROOM = 4404
export const CLOSE_ROOM_FULL = 4409
/** The player asked to leave and has left: the app goes back to the start. */
export const CLOSE_LEFT = 4410

/**
 * What happens when a player's socket says something or goes away: read the message, let the rules
 * in room-logic.ts decide, save, and tell every connected player how the room looks now. The sender
 * alone hears about an error.
 */
export class RoomSession {
  private readonly host: Host

  constructor(host: Host) {
    this.host = host
  }

  /**
   * Everything is done when this returns, except the start of a world: that waits for the world to
   * be made, so it answers a promise.
   */
  message(socketId: string, raw: unknown): void | Promise<void> {
    const message = parseClientMessage(raw)
    if (!message) {
      this.error(socketId, 'invalid-message')
      return
    }

    const room = this.host.load()
    if (!room) {
      this.host.close(socketId, CLOSE_UNKNOWN_ROOM, 'unknown-room')
      return
    }

    if (message.type === 'join') {
      const change = join(room, message.token, message.name, message.shape)
      if (!change.ok) {
        this.error(socketId, change.error)
        this.host.close(socketId, CLOSE_ROOM_FULL, change.error)
        return
      }
      this.host.attach(socketId, message.token)
      // The same player on a new socket (a phone that came back): the old one is no use any more.
      for (const socket of this.host.sockets()) {
        if (socket.id !== socketId && socket.token === message.token) {
          this.host.close(socket.id, CLOSE_REPLACED, 'replaced')
        }
      }
      this.commit(change.room, room)
      return
    }

    const token = this.host.sockets().find((socket) => socket.id === socketId)?.token
    if (token === null || token === undefined) {
      this.error(socketId, 'not-joined')
      return
    }

    if (message.type === 'leave') {
      this.leave(socketId, room, token)
      return
    }

    let change: Change
    switch (message.type) {
      case 'move':
        change = play(room, token, { x: message.x, y: message.y })
        break
      case 'choose':
        change = choose(room, token, message.shape)
        break
      case 'choose-country':
        change = chooseCountry(room, token, message.country)
        break
      case 'start':
        change = startGame(room, token)
        break
      case 'rematch':
        change = rematch(room, token)
        break
      case 'add-bot':
        change = addBot(room, token, message.seat)
        break
      case 'change-bot':
        change = changeBot(room, token, message.seat, message)
        break
      case 'remove-bot':
        change = removeBot(room, token, message.seat)
        break
    }
    if (!change.ok) {
      this.error(socketId, change.error)
      return
    }
    if (message.type === 'move') {
      this.played(room, change.room)
      return
    }
    this.commit(change.room, room)
    if (message.type === 'start' && change.room.lobby !== undefined) {
      return this.startWorld(socketId, change.room)
    }
    if (message.type === 'rematch' && change.room.house !== undefined) {
      this.host.report({
        kind: 'started',
        round: change.room.round,
        playing: playingTokens(change.room),
      })
    }
  }

  /**
   * The one who made a room for a world said "start", and the lobby is closed: the world is made
   * with the people as they are now, and everybody is told its id. When it can't be made the lobby
   * opens again and the one who asked hears `world-failed`.
   */
  private async startWorld(socketId: string, room: RoomState): Promise<void> {
    const settings = sharedWorldOf(room)
    const world = settings === null ? null : await this.host.makeWorld(settings)
    // The room was saved before the world was asked for, and nothing changes a closed lobby.
    const after = this.host.load()
    if (after === null) return
    if (world === null) {
      this.commit(worldFailed(after), after)
      this.error(socketId, 'world-failed')
      return
    }
    this.commit(worldMade(after, world), after)
    if (after.house !== undefined) this.host.report({ kind: 'world', world })
  }

  /**
   * The room's alarm has gone off: when the pause of the bot whose turn it is is over, the bot
   * plays, through the same rule as a person. A room that slept meanwhile plays it now.
   */
  wake(): void {
    const room = this.host.load()
    if (room === null) return
    const loser = awayLoser(room, this.host.now())
    if (loser !== undefined) {
      this.lostAway(room, loser)
      return
    }
    if (room.botAt === undefined || room.botAt > this.host.now()) return
    const change = playBot(room, () => this.host.random())
    if (change?.ok !== true) {
      // Not a bot's turn any more: nothing to wait for. (Should the engine refuse the bot's move,
      // it tries again after a new pause, instead of at once and for ever.)
      this.commit(room, { ...room, botAt: undefined })
      return
    }
    this.played(room, change.room)
  }

  /**
   * A move was played, by a person or a bot. The move that ends a round keeps the game, right then
   * and only once, however many players are still connected: a player who has left or lost the
   * connection by now doesn't matter.
   */
  private played(before: RoomState, after: RoomState): void {
    // The first move of a round says when the game started, which is what its duration is from.
    const played =
      before.moves.length === 0 && after.moves.length === 1
        ? { ...after, startedAt: this.host.now() }
        : after
    const finished = !isOver(before) ? finishedGame(played) : null
    if (!finished) {
      this.commit(played, before)
      return
    }
    const gameId = this.host.newGameId()
    this.host.archive(gameId, finished)
    this.commit({ ...played, gameId }, before)
    if (played.house !== undefined || played.world !== undefined) {
      const winner = finished.result.kind === 'won' ? finished.result.winner : null
      this.host.report({ kind: 'over', round: played.round, winner, gameId })
    }
  }

  /**
   * A player of a world's battle has been away from the room for a minute (or both have, and the
   * attacker, who sits first, loses): the battle ends there, the other one wins it, and the world
   * is told. No game is kept, as it didn't finish.
   */
  private lostAway(room: RoomState, seat: string): void {
    const lost = loseAway(room, seat)
    this.commit(lost, room)
    const winner = room.seats.find(({ id }) => id !== seat)?.shape ?? null
    this.host.report({ kind: 'over', round: room.round, winner })
  }

  /**
   * A player leaves for good: the others are told, the socket of the one who left is closed (so
   * that the app goes on to the start), and the room is asked to go when nobody is left. The game
   * of the round is already with the archive, which is not touched.
   */
  private leave(socketId: string, room: RoomState, token: string): void {
    const change = leave(room, token)
    if (!change.ok) {
      this.error(socketId, change.error)
      return
    }
    this.commit(change.room, room)
    for (const socket of this.host.sockets()) {
      if (socket.token === token) this.host.close(socket.id, CLOSE_LEFT, 'left')
    }
    // After the commit: the host has one alarm, and the one for the room's expiry was set there.
    if (presentCount(change.room) === 0) this.host.remove()
  }

  /** The archive has the game with this id: from now on the players are told where it is kept. */
  archived(gameId: string): void {
    const room = this.host.load()
    // A rematch may have started in the meantime: then the id belongs to a round that is over.
    if (room?.gameId !== gameId || room.archived === true) return
    this.commit({ ...room, archived: true }, room)
  }

  /**
   * A socket went away: whoever is left sees that their opponent is no longer connected. In a
   * world's room, the one without a socket is away from now on.
   */
  closed(): void {
    const room = this.host.load()
    if (!room) return
    if (room.world !== undefined) this.commit(room, room)
    else this.broadcast(room)
  }

  /** Saves the room as it is after a change of `before`, and tells everybody. */
  private commit(after: RoomState, before: RoomState): void {
    const room = withAway(this.withBotTurn(after, before), this.connected(), this.host.now())
    this.host.save(room)
    this.host.touch()
    this.broadcast(room)
  }

  /**
   * When it is a bot's turn, when it plays (`botAt`, which the host keeps with its alarm): the first
   * bot after a person after a pause of 0.6 to 1.3 seconds, a bot after a bot 0.5 to 0.7 seconds,
   * as on one screen. A change that doesn't change whose turn it is (somebody who comes back, the
   * archive's answer) keeps the time it had.
   */
  private withBotTurn(after: RoomState, before: RoomState): RoomState {
    const room: RoomState = { ...after }
    delete room.botAt
    const bot = botToMove(room)
    if (!bot) return room
    const same =
      before.round === room.round &&
      before.moves.length === room.moves.length &&
      botToMove(before)?.id === bot.id
    if (same && before.botAt !== undefined) return { ...room, botAt: before.botAt }
    const last = room.moves.at(-1)
    const afterBot = room.seats.some((seat) => isBot(seat) && seat.shape === last?.player)
    const pause = botPause(fieldOf(room), afterBot, this.host.random())
    return { ...room, botAt: this.host.now() + pause }
  }

  /** The tokens of the people with an open socket. */
  private connected(): Set<string> {
    const connected = new Set<string>()
    for (const { token, open } of this.host.sockets())
      if (open && token !== null) connected.add(token)
    return connected
  }

  private broadcast(room: RoomState): void {
    const sockets = this.host.sockets().filter((socket) => socket.open)
    const connected = this.connected()
    for (const { id, token } of sockets) {
      if (token === null) continue
      const state = stateFor(room, token, this.host.code, connected)
      if (state) this.host.send(id, state)
    }
  }

  private error(socketId: string, error: ErrorCode): void {
    this.host.send(socketId, { type: 'error', error })
  }
}
