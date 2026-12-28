import { FIRST_BOT, firstFreeShape, MAX_BOTS, playedAs } from '../shared/bots.ts'
import { applyMove, chooseMove, replayGame } from '../shared/game/index.ts'
import type { Bot, GameState, Move, Random } from '../shared/game/index.ts'
import { DEFAULT_MAP } from '../shared/protocol.ts'
import type { ErrorCode, StateMessage, StoredGame, StoredPlayer } from '../shared/protocol.ts'
import { HOUSE_LIMIT, INVITATION_MS } from '../shared/house.ts'
import {
  CLASSIC_FIELD,
  DEFAULT_PLAYERS,
  PLAYER_LIMITS,
  guestId,
  maxPlayers,
  roomConfig,
  seatId,
  seatIndex,
} from '../shared/room.ts'
import type { FieldSettings } from '../shared/room.ts'
import type { ShapeId } from '../shared/shapes.ts'
import type { SharedWorld } from '../shared/world-protocol.ts'
import { WORLD_MAPS } from '../shared/world/maps.ts'
import type { MapId } from '../shared/world/maps.ts'
import { nearbyStart } from '../shared/world/rules.ts'
import type { CountryCode, WorldMap } from '../shared/world/rules.ts'
import type { Owner } from './archive-store.ts'

/**
 * The rules of a room, as functions on its state: who may sit, which shape each one has, whose move
 * is allowed, when the game starts and when there is a rematch. No sockets, no storage, so it is
 * tested without Cloudflare. What a room keeps is only this state: the game is rebuilt from the moves with the engine in shared/game/.
 */

/** A seat with a person on it. */
export interface PersonSeat {
  /** Who this player's browser is; never sent to the other player. */
  token: string
  /**
   * The seat (`X`, `O`, `3`, …): a person takes the first one that is free; the player of the game
   * is the shape.
   */
  id: string
  name?: string
  /** The shape this player chose; the game starts when every seat has one. */
  shape?: ShapeId
  /**
   * The round this person left after, for good: they played it to its end and are not in the next
   * one. The seat stays (its id, its token and its shape), so the other seats keep their ids.
   */
  left?: number
  /**
   * The round this person plays from: a guest of a room made by a house who said yes to playing
   * from the next round. The seat is theirs from then, but not in the round it was given in.
   */
  from?: number
  ai?: undefined
}

/**
 * A seat the one who made the room gave to a bot, before the game: it has a shape from the start,
 * no token (nobody's browser) and no name, and it never leaves. The room plays its moves.
 */
export interface BotSeat {
  id: string
  ai: Bot
  shape: ShapeId
  token?: undefined
  name?: undefined
  left?: undefined
  from?: undefined
}

/** The seats of a room are kept in seat order; a seat that isn't in the list is free. */
export type Seat = PersonSeat | BotSeat

/**
 * Somebody who watches the game of a room made by a house, without a seat: they see every move,
 * can't play, and are never in a kept game. A guest is there while they have a socket to the room.
 */
export interface Guest {
  /** `g1`, `g2`, …: how the others name this guest (`guestId`). */
  id: string
  /** Who this guest's browser is; never sent to anybody. */
  token: string
  name: string
  /** The shape this guest has in the house, which is theirs when they get a seat. */
  shape?: ShapeId
  /**
   * The one who made the room invited this guest to play from the next round: until when the
   * invitation runs, in milliseconds since 1970.
   */
  invited?: number
}

/**
 * How many guests a room takes at once: as many as want to watch, which is never more than a house
 * holds, one for every shape.
 */
export const MAX_GUESTS = HOUSE_LIMIT

export interface RoomState {
  /** How big the field is and how many in a row win; a room stored before this is classic. */
  field?: FieldSettings
  /** How many people may play; a room stored before this has two seats. */
  seatCount?: number
  /** The rounds of this room are played with the eraser and the bomb. */
  tools?: true
  /** The one who made the room (the first seat) has said "start", with fewer seats taken than there are. */
  started?: boolean
  round: number
  seats: Seat[]
  moves: Move[]
  /** When the first move of this round was played; a rematch clears it. */
  startedAt?: number
  /** The id the game of this round is kept under, set when the round is over; a rematch clears it. */
  gameId?: string
  /** The archive has confirmed it has the game: only then are the players told the id. */
  archived?: boolean
  /** The code of the house this room was made from, if it was: the room tells it about its rounds. */
  house?: string
  /**
   * The id of the world that made this room for one battle between two of its players (the
   * attacker sits first): the room tells it how the battle ended, and offers no rematch.
   */
  world?: string
  /**
   * In a world's room while the battle is on, by seat: since when that person has had no open socket
   * to the room. Away for a minute loses the battle (`awayLoser`).
   */
  away?: Record<string, number>
  /** In a world's room: the seat that lost the battle by being away for a minute. The game isn't kept. */
  lost?: string
  /**
   * The room is for a world its people play together: the lobby where each of them chooses the
   * country to begin in, until the one who made the room starts the world. Such a room never plays
   * a game itself.
   */
  lobby?: WorldLobby
  /**
   * When the bot whose turn it is plays, in milliseconds since 1970: set by the session when the
   * turn comes to a bot, and kept with the room's alarm, so that the room may sleep meanwhile.
   */
  botAt?: number
  /** In a room made by a house: who watches, in the order they came in. */
  guests?: Guest[]
  /** How many guests ever came in, so that a new guest never gets the id of one before. */
  guestsMade?: number
}

/** The lobby of a room for a world. */
export interface WorldLobby {
  /** The map the world is played on; a room made before rooms named their map has none and is Europe. */
  map?: MapId
  /** The world is an easier one (`playedLevel`); absent for a room that didn't ask for one. */
  easier?: true
  /** The country each seat begins in, by seat; a seat that hasn't chosen is not in it. */
  countries: Record<string, CountryCode>
  /** The one who made the room has said "start", and the world is being made: nothing changes meanwhile. */
  starting?: boolean
  /** The id of the world the room made: everybody goes there, and the room has done its job. */
  world?: string
}

export type Change = { ok: true; room: RoomState } | { ok: false; error: ErrorCode }

export type RoomGame =
  /** Not everybody is here yet. */
  | { kind: 'waiting' }
  /** Everybody is here, and somebody has not chosen a shape yet. */
  | { kind: 'choosing' }
  | { kind: 'game'; game: GameState }
  /** The stored moves don't replay: only a rematch gets the room going again. */
  | { kind: 'damaged' }

export function newRoom(
  field: FieldSettings = CLASSIC_FIELD,
  seatCount: number = DEFAULT_PLAYERS,
  tools?: true,
): RoomState {
  return { field, seatCount, round: 0, seats: [], moves: [], ...(tools ? { tools } : {}) }
}

/** A room for a world its people play together, on this map: nobody has a country yet. */
export function newLobbyRoom(
  field: FieldSettings,
  seatCount: number,
  map: MapId = DEFAULT_MAP,
  easier?: true,
): RoomState {
  return {
    ...newRoom(field, seatCount),
    lobby: { map, ...(easier === true ? { easier } : {}), countries: {} },
  }
}

/** Who a house seats in the room it makes: a person of the house, with the shape they have there. */
export interface HouseSeat {
  token: string
  name: string
  shape: ShapeId
}

/** A bot a house seats in the room it makes, after the people: how it plays and its shape. */
export interface HouseBotSeat {
  ai: Bot
  shape: ShapeId
}

export type HouseRoomSeat = HouseSeat | HouseBotSeat

/**
 * A room made by a house for the people who said yes to an invitation (the one who invited first),
 * and the bots that play along after them: every seat is taken and has its shape, so the game is on
 * from the start and nobody else can sit down.
 */
export function newHouseRoom(
  field: FieldSettings,
  seats: readonly HouseRoomSeat[],
  house: string,
  tools?: true,
): RoomState {
  return {
    ...newRoom(field, seats.length, tools),
    seats: seats.map((seat, index): Seat => {
      const id = seatId(index)
      if ('ai' in seat) return { id, ai: { ...seat.ai }, shape: seat.shape }
      return { token: seat.token, id, name: seat.name, shape: seat.shape }
    }),
    house,
  }
}

/**
 * A room made by a house for the people who said yes to an invitation to a world: every seat is
 * taken and has its shape, and the room is the world's lobby on that world's map, where everybody
 * chooses a country and the first seat starts the world.
 */
export function newHouseLobbyRoom(
  field: FieldSettings,
  seats: readonly HouseSeat[],
  house: string,
  map: MapId = DEFAULT_MAP,
  easier?: true,
): RoomState {
  return {
    ...newHouseRoom(field, seats, house),
    lobby: { map, ...(easier === true ? { easier } : {}), countries: {} },
  }
}

/** How long a player of a world's battle may be away from its room before losing it. */
export const AWAY_MS = 60 * 1000

/** How long the attacker of a battle against a bot that stands in for a player may be away from the world before the battle lapses: a locked screen must not cost it. */
export const STAND_IN_AWAY_MS = 10 * 60 * 1000

/**
 * A room made by a world for a battle between two of its players, the attacker first, so that the
 * attacker makes the first move: both seats taken with their names and world shapes, and both away
 * until they connect, so that a battle nobody comes to ends after a minute.
 */
export function newWorldRoom(
  field: FieldSettings,
  seats: readonly HouseSeat[],
  world: string,
  now: number,
): RoomState {
  return {
    ...newRoom(field, seats.length),
    seats: seats.map(({ token, name, shape }, index) => ({
      token,
      id: seatId(index),
      name,
      shape,
    })),
    world,
    away: Object.fromEntries(seats.map((_, index) => [seatId(index), now])),
  }
}

/**
 * A world's room with who is away brought up to date: a person without an open socket is away
 * since the time they already had, or since now. Once the battle is over nobody is.
 */
export function withAway(room: RoomState, connected: ReadonlySet<string>, now: number): RoomState {
  if (room.world === undefined) return room
  if (isOver(room)) {
    if (room.away === undefined) return room
    const over = { ...room }
    delete over.away
    return over
  }
  const away: Record<string, number> = {}
  for (const seat of peopleOf(room)) {
    if (!connected.has(seat.token)) away[seat.id] = room.away?.[seat.id] ?? now
  }
  return { ...room, away }
}

/** When the first player who is away has been away for a minute, if anybody is. */
export function awayUntil(room: RoomState): number | undefined {
  const since = Object.values(room.away ?? {})
  return since.length === 0 ? undefined : Math.min(...since) + AWAY_MS
}

/**
 * The seat that loses a world's battle by being away for a minute by now, if one does: when both
 * have been, the attacker, who sits first.
 */
export function awayLoser(room: RoomState, now: number): string | undefined {
  if (room.world === undefined || isOver(room)) return undefined
  const gone = peopleOf(room).filter(({ id }) => {
    const since = room.away?.[id]
    return since !== undefined && since + AWAY_MS <= now
  })
  if (gone.length > 1) return room.seats[0]?.id
  return gone[0]?.id
}

/** The battle is lost by this seat for being away: it ends, and its game isn't kept. */
export function loseAway(room: RoomState, seat: string): RoomState {
  const lost = { ...room, lost: seat }
  delete lost.away
  return lost
}

/** The tokens of the people who play the round the room is in. */
export function playingTokens(room: RoomState): string[] {
  return playingSeats(room).flatMap((seat) => (isBot(seat) ? [] : [seat.token]))
}

export function isBot(seat: Seat): seat is BotSeat {
  return seat.ai !== undefined
}

/** The people of the room, those who left included: every seat that isn't a bot. */
function peopleOf(room: RoomState): PersonSeat[] {
  return room.seats.filter((seat): seat is PersonSeat => !isBot(seat))
}

function botsOf(room: RoomState): BotSeat[] {
  return room.seats.filter(isBot)
}

/** How many seats the room has. */
export function seatCountOf(room: RoomState): number {
  return room.seatCount ?? DEFAULT_PLAYERS
}

/**
 * Whether the game is on its way: every seat has a person or a bot, or the one who made the room
 * has said to start with those who are there; either way with at least two people, since a room
 * never plays with bots alone. From then on nobody else can sit down.
 */
function isOn(room: RoomState): boolean {
  // A room for a world plays no game: its people go to the world.
  if (room.lobby !== undefined) return false
  if (peopleOf(room).length < PLAYER_LIMITS.min) return false
  return room.started === true || room.seats.length >= seatCountOf(room)
}

/** Whether this seat is still part of the evening: it has not been left. */
function isPresent(seat: Seat): boolean {
  return seat.left === undefined
}

/** The seat of this token, unless it has been left: somebody who left is no longer in the room. */
function seatOf(room: RoomState, token: string): PersonSeat | undefined {
  return peopleOf(room).find((seat) => seat.token === token && isPresent(seat))
}

/** How many people are still in the evening; bots don't count. */
export function presentCount(room: RoomState): number {
  return peopleOf(room).filter(isPresent).length
}

/** The seats that play the round the room is in: those still there, and those who left after it. */
function playingSeats(room: RoomState): Seat[] {
  return room.seats.filter(
    (seat) =>
      (seat.left === undefined || seat.left >= room.round) &&
      (seat.from === undefined || seat.from <= room.round),
  )
}

/** The field of a room: the one it was made with, or the classic one for a room from before. */
export function fieldOf(room: RoomState): FieldSettings {
  return room.field ?? CLASSIC_FIELD
}

function ok(room: RoomState): Change {
  return { ok: true, room }
}

function fail(error: ErrorCode): Change {
  return { ok: false, error }
}

/** The shapes of the seats in seat order, when the game is on and each person has chosen. */
function shapesOf(room: RoomState): ShapeId[] | null {
  if (!isOn(room)) return null
  const seats = playingSeats(room)
  const shapes = seats.flatMap((seat) => (seat.shape === undefined ? [] : [seat.shape]))
  return shapes.length === seats.length ? shapes : null
}

/** The game of the room: it starts when it is on and every player has a shape. */
export function gameOf(room: RoomState): RoomGame {
  if (!isOn(room)) return { kind: 'waiting' }
  const shapes = shapesOf(room)
  if (!shapes) return { kind: 'choosing' }
  const replayed = replayGame(roomConfig(room.round, shapes, fieldOf(room), room.tools), room.moves)
  return replayed.ok ? { kind: 'game', game: replayed.state } : { kind: 'damaged' }
}

/** Whether somebody else than this seat has the shape. */
function takenByOther(room: RoomState, token: string, shape: ShapeId): boolean {
  return room.seats.some((seat) => seat.token !== token && seat.shape === shape)
}

/**
 * Takes a seat, or gets the same one back when the token already has one; refuses somebody new when
 * every seat is taken or the game has been started with the people who were there. The
 * shape that was asked for (the one this browser had last time) is taken when it is free and the
 * player has none yet; otherwise it is left to them to choose. A room with tools takes only an app
 * that says it can play with them (`canUseTools`), also for a seat or a place it already has.
 */
export function join(
  room: RoomState,
  token: string,
  name: string | undefined,
  shape?: ShapeId,
  canUseTools?: true,
): Change {
  if (room.tools === true && canUseTools !== true) return fail('app-too-old')
  const known = peopleOf(room).find((seat) => seat.token === token)
  if (known?.left !== undefined) return fail('left')
  if (known) {
    const seats = room.seats.map((seat) =>
      seat === known ? withShape(withName(known, name), room, shape) : seat,
    )
    return ok({ ...room, seats })
  }
  // Somebody without a seat in a room of a house comes in as a guest, to watch; the lobby of a
  // world has no game to watch.
  if (room.house !== undefined && room.lobby === undefined) return watch(room, token, name, shape)
  if (room.started === true || isStarting(room)) return fail('game-started')
  const free = freeSeats(room)[0]
  if (free === undefined) return fail('room-full')
  const seat = withShape(withName({ token, id: free }, name), room, shape)
  return ok({ ...room, seats: inSeatOrder([...room.seats, seat]) })
}

/**
 * Comes in as a guest of a room made by a house, or says the name again: a guest has a name (the
 * one of the house) and, when no seat and no other guest has it, the shape asked for (the one of the
 * house), which is theirs if they get a seat.
 */
function watch(
  room: RoomState,
  token: string,
  name: string | undefined,
  shape: ShapeId | undefined,
): Change {
  const guests = room.guests ?? []
  const known = guests.find((guest) => guest.token === token)
  if (known) {
    const renamed = name === undefined ? known : { ...known, name }
    return ok({ ...room, guests: guests.map((guest) => (guest === known ? renamed : guest)) })
  }
  // A name is how the players know who watches: without one the room is as full as it was.
  if (name === undefined) return fail('room-full')
  if (guests.length >= MAX_GUESTS) return fail('room-full')
  const made = (room.guestsMade ?? 0) + 1
  const held = (candidate: ShapeId) =>
    room.seats.some((seat) => seat.shape === candidate) ||
    guests.some((guest) => guest.shape === candidate)
  const guest: Guest = {
    id: guestId(made),
    token,
    name,
    ...(shape === undefined || held(shape) ? {} : { shape }),
  }
  return ok({ ...room, guests: [...guests, guest], guestsMade: made })
}

/** The guest of this browser, if it is one. */
export function guestOf(room: RoomState, token: string): Guest | undefined {
  return room.guests?.find((guest) => guest.token === token)
}

/**
 * Whether somebody who joins a room of a house is new to it: no seat and no place as a guest. The
 * room asks its house first (`House.knows`), so that only the people of the house watch, and not
 * whoever guessed the room's four letters.
 */
export function newToHouseRoom(room: RoomState, token: string): boolean {
  return (
    room.house !== undefined &&
    room.lobby === undefined &&
    peopleOf(room).every((seat) => seat.token !== token) &&
    guestOf(room, token) === undefined
  )
}

/** A guest goes, whenever they want, also in the middle of a round. */
export function leaveAsGuest(room: RoomState, token: string): Change {
  if (!guestOf(room, token)) return fail('not-joined')
  return ok({ ...room, guests: (room.guests ?? []).filter((guest) => guest.token !== token) })
}

/** The guests without an open socket to the room have gone. */
export function withoutGoneGuests(room: RoomState, connected: ReadonlySet<string>): RoomState {
  if (room.guests === undefined || room.guests.every(({ token }) => connected.has(token))) {
    return room
  }
  return { ...room, guests: room.guests.filter(({ token }) => connected.has(token)) }
}

/** The invitations of guests that ran out by `now` are over. */
export function withoutLapsedInvitations(room: RoomState, now: number): RoomState {
  if (!(room.guests ?? []).some(({ invited }) => invited !== undefined && invited <= now)) {
    return room
  }
  return {
    ...room,
    guests: (room.guests ?? []).map((guest) => {
      return guest.invited === undefined || guest.invited > now ? guest : uninvited(guest)
    }),
  }
}

/** A guest without the invitation they had. */
function uninvited(guest: Guest): Guest {
  const rest = { ...guest }
  delete rest.invited
  return rest
}

/** When the first invitation of a guest runs out, if a guest has one. */
export function invitationUntil(room: RoomState): number | undefined {
  const until = (room.guests ?? []).flatMap(({ invited }) =>
    invited === undefined ? [] : [invited],
  )
  return until.length === 0 ? undefined : Math.min(...until)
}

/** Why this guest can't get a seat now, or null when they can. */
function seatRefused(room: RoomState, guest: Guest): ErrorCode | null {
  if (guest.shape === undefined) return 'shape-needed'
  const { shape } = guest
  if (room.seats.some((seat) => seat.shape === shape)) return 'shape-taken'
  // Those who left keep their seat: the room counts every seat it has given.
  if (room.seats.length >= maxPlayers(fieldOf(room))) return 'room-full'
  return null
}

/**
 * The one who made a room of a house invites a guest to play from the next round on: the guest has
 * a minute to answer (`INVITATION_MS`). The guest needs a shape nobody at the table has, and a seat
 * must be left under what the field takes.
 */
export function inviteGuest(room: RoomState, token: string, id: string, now: number): Change {
  const refused = hostOnly(room, token)
  if (refused) return fail(refused)
  const guest = room.guests?.find((candidate) => candidate.id === id)
  if (!guest) return fail('no-guest')
  const why = seatRefused(room, guest)
  if (why) return fail(why)
  const invited = { ...guest, invited: now + INVITATION_MS }
  return ok({
    ...room,
    guests: (room.guests ?? []).map((candidate) => (candidate === guest ? invited : candidate)),
  })
}

/**
 * A guest answers the invitation to play. No ends it; yes gives them the next seat after the last
 * one, so that the other seats keep their ids, with the shape they have, from the next round on.
 */
export function answerGuest(room: RoomState, token: string, yes: boolean, now: number): Change {
  const guest = guestOf(room, token)
  if (guest?.invited === undefined || guest.invited <= now) return fail('no-invitation')
  const guests = room.guests ?? []
  if (!yes) {
    const declined = uninvited(guest)
    return ok({ ...room, guests: guests.map((other) => (other === guest ? declined : other)) })
  }
  const why = seatRefused(room, guest)
  if (why) return fail(why)
  const index = Math.max(-1, ...room.seats.map(({ id }) => seatIndex(id))) + 1
  const seat: PersonSeat = {
    token,
    id: seatId(index),
    name: guest.name,
    ...(guest.shape === undefined ? {} : { shape: guest.shape }),
    from: room.round + 1,
  }
  const seated: RoomState = {
    ...room,
    seatCount: Math.max(seatCountOf(room), index + 1),
    seats: [...room.seats, seat],
  }
  // Another guest's invitation ends once there is no seat for them any more, so that nobody is
  // left with a question whose yes can only be refused.
  const others = guests
    .filter((other) => other !== guest)
    .map((other) =>
      other.invited !== undefined && seatRefused(seated, other) ? uninvited(other) : other,
    )
  return ok({ ...seated, guests: others })
}

/** Whether the world of a room for a world is being made or has been: its lobby is closed. */
function isStarting(room: RoomState): boolean {
  return room.lobby?.starting === true || room.lobby?.world !== undefined
}

/** The seats nobody has, first to last. */
function freeSeats(room: RoomState): string[] {
  const taken = new Set(room.seats.map(({ id }) => id))
  return Array.from({ length: seatCountOf(room) }, (_, index) => seatId(index)).filter(
    (id) => !taken.has(id),
  )
}

function inSeatOrder(seats: Seat[]): Seat[] {
  return seats.toSorted((a, b) => seatIndex(a.id) - seatIndex(b.id))
}

function withName(seat: PersonSeat, name: string | undefined): PersonSeat {
  return name === undefined ? seat : { ...seat, name }
}

function withShape(seat: PersonSeat, room: RoomState, shape: ShapeId | undefined): PersonSeat {
  if (shape === undefined || seat.shape !== undefined || takenByOther(room, seat.token, shape))
    return seat
  return { ...seat, shape }
}

/**
 * Chooses a shape, or another one, for as long as the game hasn't started: it starts when every
 * seat has one, and from then on the shapes are the players of the evening. A bot that had the
 * shape gives way to the first shape that nobody has.
 */
export function choose(room: RoomState, token: string, shape: ShapeId): Change {
  const seat = seatOf(room, token)
  if (!seat) return fail('not-joined')
  const current = gameOf(room)
  if (current.kind === 'game' || current.kind === 'damaged') return fail('shape-locked')
  if (isStarting(room)) return fail('shape-locked')
  const holder = room.seats.find((other) => other !== seat && other.shape === shape)
  if (holder && !isBot(holder)) return fail('shape-taken')
  const seats = room.seats.map((candidate) =>
    candidate === seat ? { ...candidate, shape } : candidate,
  )
  if (!holder) return ok({ ...room, seats })
  const taken = new Set(seats.flatMap((other) => (other.shape === undefined ? [] : [other.shape])))
  const moved = { ...holder, shape: firstFreeShape(taken) }
  return ok({ ...room, seats: seats.map((other) => (other === holder ? moved : other)) })
}

/** The countries the other seats have chosen. */
function theirCountries(lobby: WorldLobby, id: string): CountryCode[] {
  return Object.entries(lobby.countries).flatMap(([other, country]) =>
    other === id ? [] : [country],
  )
}

/**
 * In a room for a world: chooses the country to begin in, or another one, until the world starts.
 * A country that isn't on the room's map is no message of ours; one somebody else has is
 * `country-taken`; one that borders another seat's country, over land or sea, is `country-near`
 * (issue #258). The seat's own country doesn't count, so it can choose it again or move away. A test may pass a small map (`only`) in place of the room's.
 */
export function chooseCountry(
  room: RoomState,
  token: string,
  country: CountryCode,
  only?: WorldMap,
): Change {
  const seat = seatOf(room, token)
  if (!seat) return fail('not-joined')
  const { lobby } = room
  if (lobby === undefined) return fail('invalid-message')
  const map = only ?? WORLD_MAPS[lobby.map ?? DEFAULT_MAP]
  if (!map.some(({ code }) => code === country)) return fail('invalid-message')
  if (isStarting(room)) return fail('game-started')
  const taken = Object.entries(lobby.countries).some(
    ([id, theirs]) => id !== seat.id && theirs === country,
  )
  if (taken) return fail('country-taken')
  if (nearbyStart(map, country, theirCountries(lobby, seat.id)) !== null) {
    return fail('country-near')
  }
  return ok({ ...room, lobby: { ...lobby, countries: { ...lobby.countries, [seat.id]: country } } })
}

/**
 * In a room for a world: the one who made it says "start". It needs at least two people, each with
 * a shape and a country; from then on the lobby is closed while the world is made (`worldMade`,
 * `worldFailed`).
 */
function startWorld(room: RoomState, lobby: WorldLobby, token: string): Change {
  const refused = hostOnly(room, token)
  if (refused) return fail(refused)
  if (isStarting(room)) return fail('game-started')
  if (room.seats.length < PLAYER_LIMITS.min) return fail('not-enough-players')
  if (room.seats.some((seat) => seat.shape === undefined)) return fail('shape-needed')
  if (room.seats.some(({ id }) => lobby.countries[id] === undefined)) return fail('country-needed')
  const map = WORLD_MAPS[lobby.map ?? DEFAULT_MAP]
  const chosen = room.seats.flatMap(({ id }) => lobby.countries[id] ?? [])
  if (chosen.some((country) => nearbyStart(map, country, chosen) !== null)) {
    return fail('country-near')
  }
  return ok({ ...room, lobby: { ...lobby, starting: true } })
}

/**
 * What a room for a world hands the world it makes: its map, its field and its people in seat
 * order, each with their token, name, shape and country. Null while somebody has no shape or
 * country.
 */
export function sharedWorldOf(room: RoomState): SharedWorld | null {
  const { lobby } = room
  if (lobby === undefined) return null
  const players = peopleOf(room).flatMap(({ id, token, name, shape }) => {
    const country = lobby.countries[id]
    return shape === undefined || country === undefined
      ? []
      : [{ token, name: name ?? '', shape, country }]
  })
  return players.length === room.seats.length
    ? {
        map: lobby.map ?? DEFAULT_MAP,
        ...(lobby.easier === true ? { easier: true as const } : {}),
        field: fieldOf(room),
        players,
      }
    : null
}

/** The world of a room for a world has been made, with this id: everybody is told where to go. */
export function worldMade(room: RoomState, world: string): RoomState {
  return room.lobby === undefined ? room : { ...room, lobby: { ...openLobby(room.lobby), world } }
}

/** The world couldn't be made: the lobby is open again, and starting can be tried again. */
export function worldFailed(room: RoomState): RoomState {
  if (room.lobby === undefined || room.lobby.world !== undefined) return room
  return { ...room, lobby: openLobby(room.lobby) }
}

/** A lobby no longer starting: its map and countries as they are. */
function openLobby(lobby: WorldLobby): WorldLobby {
  return {
    ...(lobby.map === undefined ? {} : { map: lobby.map }),
    ...(lobby.easier === true ? { easier: lobby.easier } : {}),
    countries: lobby.countries,
  }
}

/**
 * Starts the game with the people and bots who are there, when the room has more seats than that:
 * only for the one who made it (the first seat), with at least two people who all have a shape. A
 * room whose seats are all taken starts by itself, as soon as everybody has chosen.
 */
export function startGame(room: RoomState, token: string): Change {
  if (room.lobby !== undefined) return startWorld(room, room.lobby, token)
  const refused = hostOnly(room, token)
  if (refused) return fail(refused)
  if (isOn(room)) return fail('game-started')
  if (peopleOf(room).length < PLAYER_LIMITS.min) return fail('not-enough-players')
  if (room.seats.some((seat) => seat.shape === undefined)) return fail('shape-needed')
  return ok({ ...room, started: true })
}

/** Why this token may not set up the room, or null when it may: only the one who made it (the first seat). */
function hostOnly(room: RoomState, token: string): ErrorCode | null {
  if (!seatOf(room, token)) return 'not-joined'
  if (room.seats[0]?.token !== token) return 'not-host'
  return null
}

/**
 * Whether the game itself has started, so the bots are as they are: until then, while somebody in a
 * full room still chooses a shape, the one who made the room may still change or remove a bot.
 */
function hasStarted(room: RoomState): boolean {
  const { kind } = gameOf(room)
  return kind === 'game' || kind === 'damaged'
}

/**
 * Puts a bot on a free seat, for the one who made the room, before the game: with the level and
 * character of the last bot in seat order (Gemiddeld and Gewoon for the first one) and the first
 * shape nobody has. At most `MAX_BOTS` bots, and a seat stays for a second person while there isn't
 * one, since a room never plays with bots alone. A seat that somebody has just taken is
 * `seat-taken`.
 */
export function addBot(room: RoomState, token: string, seat: string): Change {
  const refused = hostOnly(room, token)
  if (refused) return fail(refused)
  // A world is for people: every player of it has a browser of their own.
  if (room.lobby !== undefined) return fail('invalid-message')
  const index = seatIndex(seat)
  if (!(index < seatCountOf(room))) return fail('invalid-message')
  // Before whether the game is on: somebody who has just taken the last seat has started it too.
  if (room.seats.some(({ id }) => id === seat)) return fail('seat-taken')
  if (isOn(room)) return fail('game-started')
  const bots = botsOf(room)
  if (bots.length >= MAX_BOTS) return fail('too-many-bots')
  // The people who are there, and the seats that would still be free for more.
  const free = seatCountOf(room) - room.seats.length - 1
  if (peopleOf(room).length + free < PLAYER_LIMITS.min) return fail('not-enough-players')
  const taken = new Set(room.seats.flatMap(({ shape }) => (shape === undefined ? [] : [shape])))
  const added: BotSeat = {
    id: seat,
    ai: { ...(bots.at(-1)?.ai ?? FIRST_BOT) },
    shape: firstFreeShape(taken),
  }
  return ok({ ...room, seats: inSeatOrder([...room.seats, added]) })
}

/**
 * Another level, character or shape for the bot on this seat, for the one who made the room, before
 * the game. A shape somebody else has is `shape-taken`.
 */
export function changeBot(
  room: RoomState,
  token: string,
  seat: string,
  change: {
    level?: Bot['level'] | undefined
    character?: Bot['character'] | undefined
    shape?: ShapeId | undefined
  },
): Change {
  const refused = hostOnly(room, token)
  if (refused) return fail(refused)
  if (hasStarted(room)) return fail('game-started')
  const bot = botsOf(room).find(({ id }) => id === seat)
  if (!bot) return fail('invalid-message')
  const { level = bot.ai.level, character = bot.ai.character, shape = bot.shape } = change
  if (room.seats.some((other) => other !== bot && other.shape === shape)) return fail('shape-taken')
  const changed: BotSeat = { id: bot.id, ai: { level, character }, shape }
  return ok({ ...room, seats: room.seats.map((other) => (other === bot ? changed : other)) })
}

/** Takes the bot off this seat, which is free again: for the one who made the room, before the game. */
export function removeBot(room: RoomState, token: string, seat: string): Change {
  const refused = hostOnly(room, token)
  if (refused) return fail(refused)
  if (hasStarted(room)) return fail('game-started')
  if (!botsOf(room).some(({ id }) => id === seat)) return fail('invalid-message')
  return ok({ ...room, seats: room.seats.filter(({ id }) => id !== seat) })
}

/** What a move does where: a mark at the cell, or a tool. */
export type RoomMove = Pick<Move, 'x' | 'y' | 'kind'>

/** A move of the player with this token; only the engine decides whether it is allowed. */
export function play(room: RoomState, token: string, move: RoomMove): Change {
  const seat = seatOf(room, token)
  if (!seat) return fail('not-joined')
  // A seat given to a guest plays from the next round.
  if (seat.from !== undefined && seat.from > room.round) return fail('not-your-turn')
  return playAt(room, seat, move)
}

/** The bot whose turn it is, or null when it is a person's turn or there is no game going on. */
export function botToMove(room: RoomState): BotSeat | null {
  const current = gameOf(room)
  if (current.kind !== 'game' || current.game.status.kind !== 'playing') return null
  const { next } = current.game.status
  return botsOf(room).find(({ shape }) => shape === next) ?? null
}

/**
 * The move of the bot whose turn it is, chosen by the engine with these random numbers and played
 * through the same rule as a person's; null when it isn't a bot's turn.
 */
export function playBot(room: RoomState, random: Random): Change | null {
  const current = gameOf(room)
  const bot = botToMove(room)
  if (!bot || current.kind !== 'game') return null
  const move = chooseMove(current.game, bot.shape, playedAs(bot.ai, fieldOf(room)), random)
  return move ? playAt(room, bot, move) : null
}

function playAt(room: RoomState, seat: Seat, { x, y, kind }: RoomMove): Change {
  if (room.lost !== undefined) return fail('game-over')
  const current = gameOf(room)
  if (current.kind === 'waiting') return fail('waiting-for-opponent')
  if (current.kind === 'choosing' || seat.shape === undefined) return fail('shape-needed')
  if (current.kind === 'damaged') return fail('room-damaged')

  const result = applyMove(current.game, {
    player: seat.shape,
    x,
    y,
    ...(kind === undefined ? {} : { kind }),
  })
  return result.ok ? ok({ ...room, moves: [...result.state.moves] }) : fail(result.error)
}

/**
 * A new round once the game is over (or damaged): the next player starts. It is played by the
 * people who are still there, so when fewer than two are left the room is over.
 */
export function rematch(room: RoomState, token: string): Change {
  if (!seatOf(room, token)) return fail('not-joined')
  // A world's battle is played once: a new battle is a new attack.
  if (room.world !== undefined) return fail('room-over')
  const current = gameOf(room)
  if (current.kind === 'waiting') return fail('waiting-for-opponent')
  if (current.kind === 'choosing') return fail('shape-needed')
  if (current.kind === 'game' && current.game.status.kind === 'playing')
    return fail('game-not-over')
  if (presentCount(room) < PLAYER_LIMITS.min) return fail('room-over')
  return ok({
    field: room.field,
    seatCount: room.seatCount,
    ...(room.tools === undefined ? {} : { tools: room.tools }),
    started: room.started,
    round: room.round + 1,
    seats: room.seats,
    moves: [],
    ...(room.house === undefined ? {} : { house: room.house }),
    ...(room.guests === undefined ? {} : { guests: room.guests }),
    ...(room.guestsMade === undefined ? {} : { guestsMade: room.guestsMade }),
  })
}

/**
 * Leaves the evening for good, once the round is over (or damaged): the seat is marked with the
 * round it was in, so that this round still has all its players and the next one has not.
 */
export function leave(room: RoomState, token: string): Change {
  const seat = seatOf(room, token)
  if (!seat) return fail('not-joined')
  const current = gameOf(room)
  if (room.lost !== undefined) {
    // Lost by being away: over, whatever the moves say.
  } else if (current.kind === 'waiting' || current.kind === 'choosing') {
    return fail('game-not-over')
  } else if (current.kind === 'game' && current.game.status.kind === 'playing') {
    return fail('game-not-over')
  }
  return ok({
    ...room,
    seats: room.seats.map((candidate) =>
      candidate === seat ? { ...candidate, left: room.round } : candidate,
    ),
  })
}

/**
 * Whether the round has been won or drawn, or a world's battle lost by being away. A damaged or
 * waiting room is not over.
 */
export function isOver(room: RoomState): boolean {
  if (room.lost !== undefined) return true
  const current = gameOf(room)
  return current.kind === 'game' && current.game.status.kind !== 'playing'
}

/** What a room hands over to be kept when a round ends: a game without the id and the time. */
export type Finished = Omit<StoredGame, 'id' | 'finishedAt'> & {
  /**
   * The token of everyone who sat at the game, with the player they were: how the server finds
   * "your games" again, and whether they won. A bot has no token and is no owner.
   */
  owners: Owner[]
}

/** The finished round of a room as it is kept, or null when the round isn't over. */
export function finishedGame(room: RoomState): Finished | null {
  // A battle lost by being away didn't finish: there is no game to keep.
  if (room.lost !== undefined) return null
  const current = gameOf(room)
  if (current.kind !== 'game') return null
  const { status, config, moves } = current.game
  if (status.kind === 'playing') return null
  return {
    config: { ...config, players: [...config.players] },
    moves: [...moves],
    ...(room.startedAt === undefined ? {} : { startedAt: room.startedAt }),
    // The players of a game are its shapes, in seat order: those who play this round. A bot is
    // kept as it played: even-handed on a field without characters.
    players: playingSeats(room).flatMap((seat): StoredPlayer[] => {
      if (seat.shape === undefined) return []
      if (isBot(seat)) return [{ id: seat.shape, ai: { ...playedAs(seat.ai, fieldOf(room)) } }]
      return [{ id: seat.shape, ...(seat.name === undefined ? {} : { name: seat.name }) }]
    }),
    result: status.kind === 'won' ? { kind: 'won', winner: status.winner } : { kind: 'draw' },
    owners: playingSeats(room).flatMap((seat) =>
      seat.shape === undefined || isBot(seat) ? [] : [{ token: seat.token, player: seat.shape }],
    ),
  }
}

/** The room as the player with this token sees it, or null when they have no seat. */
export function stateFor(
  room: RoomState,
  token: string,
  code: string,
  connected: ReadonlySet<string>,
  now = 0,
): StateMessage | null {
  const seat = seatOf(room, token)
  // A guest sees what everybody sees, as somebody who has no seat.
  const you = seat?.id ?? guestOf(room, token)?.id
  if (you === undefined) return null
  const current = gameOf(room)
  // The game is there once everybody has a shape; a damaged room shows an empty board until
  // someone starts a rematch.
  const shapes = shapesOf(room)
  const config = shapes ? roomConfig(room.round, shapes, fieldOf(room), room.tools) : undefined
  return {
    type: 'state',
    code,
    you,
    field: { ...fieldOf(room) },
    seats: seatCountOf(room),
    round: room.round,
    ...(room.tools === undefined ? {} : { tools: room.tools }),
    players: room.seats.map((other) =>
      // A bot is never away: the room itself plays it.
      isBot(other)
        ? { id: other.id, ai: { ...other.ai }, shape: other.shape, connected: true }
        : {
            id: other.id,
            ...(other.name === undefined ? {} : { name: other.name }),
            ...(other.shape === undefined ? {} : { shape: other.shape }),
            connected: connected.has(other.token),
            ...(other.left === undefined ? {} : { left: true }),
          },
    ),
    ...(config ? { config: { ...config, players: [...config.players] } } : {}),
    moves: current.kind === 'game' ? [...current.game.moves] : [],
    // Telling the id before the archive has the game would send people to a link that isn't there yet.
    ...(room.gameId === undefined || room.archived !== true ? {} : { gameId: room.gameId }),
    ...(room.house === undefined ? {} : { house: room.house }),
    ...(room.lobby === undefined
      ? {}
      : {
          lobby: {
            map: room.lobby.map ?? DEFAULT_MAP,
            ...(room.lobby.easier === true ? { easier: true as const } : {}),
            countries: { ...room.lobby.countries },
            ...(room.lobby.world === undefined ? {} : { world: room.lobby.world }),
          },
        }),
    ...(room.world === undefined ? {} : { world: room.world }),
    ...(room.lost === undefined ? {} : { lost: room.lost }),
    ...(room.house === undefined
      ? {}
      : {
          guests: (room.guests ?? []).map(({ id, name, shape, invited }) => ({
            id,
            name,
            ...(shape === undefined ? {} : { shape }),
            ...(invited !== undefined && invited > now ? { invited: true as const } : {}),
          })),
        }),
  }
}

/**
 * A room as it was stored by an earlier version, when the players were `X` and `O` and nobody chose
 * a shape: a game in progress goes on with the cross and the circle. Rooms made since never hold
 * those ids in a move, so a room that is already in the new form comes back unchanged.
 */
export function upgradeRoom(room: RoomState): RoomState {
  const legacy = room.moves.some((move) => move.player === 'X' || move.player === 'O')
  if (!legacy) return room
  const legacyShapes: Record<string, ShapeId> = { X: 'cross', O: 'circle' }
  return {
    ...room,
    // Rooms from then had no bots.
    seats: peopleOf(room).map((seat) => ({ ...seat, shape: seat.shape ?? legacyShapes[seat.id] })),
    moves: room.moves.map((move) => ({
      ...move,
      player: legacyShapes[move.player] ?? move.player,
    })),
  }
}
