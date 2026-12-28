import { HOUSE_LIMIT, INVITATION_MS, nameNumbers } from '../shared/house.ts'
import type { Answer, MemberStatus } from '../shared/house.ts'
import { firstFreeShape } from '../shared/bots.ts'
import type { HouseBot, HouseErrorCode, HouseState } from '../shared/house-protocol.ts'
import { DEFAULT_MAP } from '../shared/protocol.ts'
import type { FieldSettings } from '../shared/room.ts'
import type { ShapeId } from '../shared/shapes.ts'
import type { MapId } from '../shared/world/maps.ts'
import type { HouseRoomSeat } from './room-logic.ts'
import { EXPIRES_AFTER_MS } from './room-expiry.ts'
import type { ReportedPerson, RoomReport } from './room-session.ts'

/**
 * The rules of a house, as functions on the people who have it open and on what the house keeps
 * (its invitations and its games): pure, so that they are tested without Cloudflare. Who is in the
 * house is who has it open, plus the people of its invitations and of the rounds being played in its
 * rooms, who may have the house closed (docs/architecture/house.md).
 */

/** Who a person is in the house; kept with their socket, so it survives the house sleeping. */
export interface Member {
  token: string
  name: string
  shape?: ShapeId
  /** When this person came in, in milliseconds since 1970: the order of the list. */
  since: number
}

/** A socket of the house and, once it has joined, who is on it. */
export interface Present {
  id: string
  member: Member
}

/**
 * A person as an invitation or a game keeps them: who they were in the house when they were
 * invited, with the id they had in its list then.
 */
export interface Person {
  token: string
  id: string
  name: string
  shape: ShapeId
}

/**
 * Somebody who watches a game of the house as a guest, as its room told the house: the id is the
 * one they had in the list when the house first heard of them.
 */
export interface Watcher {
  token: string
  id: string
  name: string
  shape?: ShapeId
}

/** An invitation to a game: from one person to others, who answer within a minute. */
export interface Invitation {
  from: Person
  field: FieldSettings
  /** A world its people play together: the room is made for its lobby. */
  world?: true
  /** The map of that world; an invitation kept before maps (#182) has none and is Europe. */
  map?: MapId
  /** The world is an easier one (`playedLevel`). */
  easier?: true
  /** The game is played with the eraser and the bomb. */
  tools?: true
  invited: (Person & { answer: Answer })[]
  /** The bots that play along, in the order of the form; they sit after the people. */
  bots?: HouseBot[]
  /** When it is over by itself, in milliseconds since 1970. */
  lapses: number
}

/** A room the house made, and what it last heard about its round. */
export interface HouseGame {
  room: string
  field: FieldSettings
  /** The room is the lobby of a world its people play together. */
  world?: true
  /** The map of that world; a game kept before maps (#182) has none and is Europe. */
  map?: MapId
  /** Set once that world has been made: its id. The people are free again, the world is theirs. */
  worldId?: string
  round: number
  /** Who plays this round, the one who invited first. */
  players: Person[]
  /** The shapes of the bots that play along, in seat order, after the people. */
  bots?: ShapeId[]
  /** Set once the round is over: the winner (a shape), or null for a draw. */
  over?: { winner: string | null }
  /** Who watches as a guest; a game kept before guests has none. */
  guests?: Watcher[]
  /** When the house last heard from the room. */
  heard: number
}

/** What a house keeps in its storage, besides its code. */
export interface HouseData {
  invitations: Invitation[]
  games: HouseGame[]
  /** How many games of its rooms the archive told the house it has (`kept`). */
  played?: number
}

export const EMPTY_HOUSE: HouseData = { invitations: [], games: [] }

/** How many of its worlds a house shows: the newest ones. */
export const WORLDS_SHOWN = 10

/** How many games a house remembers: the newest ones. */
export const GAMES_KEPT = 50

export type Joined = { ok: true; member: Member } | { ok: false; error: HouseErrorCode }
export type Changed = { ok: true; data: HouseData } | { ok: false; error: HouseErrorCode }

/**
 * Whether a round is being played in this room: the room hasn't said it is over, and has said
 * something within a day (a room nobody plays in is gone after a day).
 */
function isRunning(game: HouseGame, now: number): boolean {
  return game.over === undefined && game.worldId === undefined && isAlive(game, now)
}

/**
 * Whether a game is still the house's: its room may still be there and it isn't a world (a world is
 * played elsewhere once it has been made). Between two rounds it is, until a day without a word.
 */
function isLive(game: HouseGame, now: number): boolean {
  return game.worldId === undefined && isAlive(game, now)
}

/** Whether the room may still be there: the house has heard from it within a day. */
function isAlive(game: HouseGame, now: number): boolean {
  return now - game.heard < EXPIRES_AFTER_MS
}

/** Who watches the games of the house whose room may still be there. */
function watchers(data: HouseData, now: number): Watcher[] {
  return data.games.filter((game) => isAlive(game, now)).flatMap((game) => game.guests ?? [])
}

/** The people an invitation still holds: the one who invited, and those who didn't say no. */
function bound(invitation: Invitation): Person[] {
  return [invitation.from, ...invitation.invited.filter(({ answer }) => answer !== 'no')]
}

/**
 * The people the house keeps besides those who have it open: invited, inviting, playing or
 * watching.
 */
function kept(data: HouseData, now: number): Watcher[] {
  return [
    ...data.invitations.flatMap(bound),
    ...data.games.filter((game) => isRunning(game, now)).flatMap(({ players }) => players),
    ...watchers(data, now),
  ]
}

/** Everybody in the house with the shape they have: those who have it open and those it keeps. */
function occupants(
  present: readonly Present[],
  data: HouseData,
  now: number,
): { token: string; shape?: ShapeId | undefined }[] {
  return [...present.map(({ member }) => member), ...kept(data, now)]
}

/**
 * The shapes of the bots of the games the house still knows of, running or between two rounds:
 * nobody in it takes one for as long as the game is alive, since shapes are unique in a house and a
 * rematch brings the same bots back. A bot of an invitation has no shape held yet.
 */
function botShapes(data: HouseData, now: number): ShapeId[] {
  return data.games.filter((game) => isLive(game, now)).flatMap((game) => game.bots ?? [])
}

/**
 * The shapes somebody in the house has: those who have it open, those it keeps, and the bots of
 * the games the house knows of.
 */
export function heldShapes(
  present: readonly Present[],
  data: HouseData,
  now: number,
): Set<ShapeId> {
  return new Set([
    ...occupants(present, data, now).flatMap(({ shape }) => (shape === undefined ? [] : [shape])),
    ...botShapes(data, now),
  ])
}

/** What this person is doing in the house. */
export function statusOf(data: HouseData, token: string, now: number): MemberStatus {
  const playing = data.games.some(
    (game) => isRunning(game, now) && game.players.some((player) => player.token === token),
  )
  if (playing) return 'playing'
  if (watchers(data, now).some((watcher) => watcher.token === token)) return 'watching'
  if (data.invitations.some(({ from }) => from.token === token)) return 'inviting'
  const invited = data.invitations.some(({ invited }) =>
    invited.some((person) => person.token === token && person.answer !== 'no'),
  )
  return invited ? 'invited' : 'free'
}

/**
 * Somebody comes in, or says their name again. The shape they ask for is theirs when nobody else
 * has it; otherwise they keep the one they have on another socket, or in a game or an invitation of
 * the house, or have none and choose. A browser that is there already keeps its place in the list.
 */
export function join(
  present: readonly Present[],
  token: string,
  name: string,
  shape: ShapeId | undefined,
  now: number,
  data: HouseData = EMPTY_HOUSE,
): Joined {
  const rest = occupants(present, data, now).filter((person) => person.token !== token)
  const before = present.find(({ member }) => member.token === token)?.member
  if (!before && new Set(rest.map((person) => person.token)).size >= HOUSE_LIMIT) {
    return { ok: false, error: 'house-full' }
  }
  const bots = botShapes(data, now)
  const holds = (candidate: ShapeId) =>
    bots.includes(candidate) || rest.some((person) => person.shape === candidate)
  const had = before?.shape ?? kept(data, now).find((person) => person.token === token)?.shape
  const wanted = shape !== undefined && !holds(shape) ? shape : undefined
  const keptShape = had !== undefined && !holds(had) ? had : undefined
  const chosen = wanted ?? keptShape
  return {
    ok: true,
    member: {
      token,
      name,
      ...(chosen === undefined ? {} : { shape: chosen }),
      since: before?.since ?? now,
    },
  }
}

/**
 * Somebody chooses a shape: theirs, unless somebody else in the house has it. Only somebody free
 * can: an invitation and a game are played with the shape someone had when they were invited.
 */
export function choose(
  present: readonly Present[],
  member: Member,
  shape: ShapeId,
  data: HouseData = EMPTY_HOUSE,
  now = 0,
): Joined {
  if (statusOf(data, member.token, now) !== 'free') return { ok: false, error: 'not-free' }
  const rest = occupants(present, data, now).filter((person) => person.token !== member.token)
  if (rest.some((person) => person.shape === shape) || botShapes(data, now).includes(shape)) {
    return { ok: false, error: 'shape-taken' }
  }
  return { ok: true, member: { ...member, shape } }
}

/**
 * The people in the list, each once: those who have the house open in the order they came in (a
 * browser with two sockets is one person, with the id of its first socket), then those the house
 * keeps who don't have it open.
 */
function everyone(
  present: readonly Present[],
  data: HouseData,
  now: number,
): { id: string; token: string; name: string; shape?: ShapeId | undefined }[] {
  const seen = new Set<string>()
  const once = (person: { token: string }) => {
    if (seen.has(person.token)) return false
    seen.add(person.token)
    return true
  }
  const open = [...present]
    .sort((a, b) => a.member.since - b.member.since || a.id.localeCompare(b.id))
    .map(({ id, member }) => ({ ...member, id }))
    .filter(once)
  return [...open, ...kept(data, now).filter(once)]
}

/** A person someone invites: somebody who has the house open, by the id the list shows. */
function invitee(present: readonly Present[], id: string): Present | undefined {
  return present.find((candidate) => candidate.id === id)
}

/**
 * Somebody invites others to a game on a field, with bots that play along. Everybody in it must be
 * free and have a shape, so that the room can be made with the shapes of the house; a bot's shape
 * is one nobody in the house has (the message has checked how many there are). The invitation runs
 * for a minute.
 */
export function invite(
  present: readonly Present[],
  data: HouseData,
  from: Present,
  ids: readonly string[],
  field: FieldSettings,
  now: number,
  world?: MapId,
  bots: readonly HouseBot[] = [],
  tools?: true,
  easier?: true,
): Changed {
  const people: Present[] = []
  for (const id of ids) {
    const found = invitee(present, id)
    if (!found || found.member.token === from.member.token) return { ok: false, error: 'not-free' }
    if (!people.some(({ member }) => member.token === found.member.token)) people.push(found)
  }
  // Everybody must be free and have a shape: the room is played with the shapes of the house.
  const asPerson = ({ id, member }: Present): Person | HouseErrorCode => {
    if (statusOf(data, member.token, now) !== 'free') return 'not-free'
    if (member.shape === undefined) return 'shape-needed'
    return { token: member.token, id, name: member.name, shape: member.shape }
  }
  const inviter = asPerson(from)
  if (typeof inviter === 'string') return { ok: false, error: inviter }
  const invited: Invitation['invited'] = []
  for (const person of people) {
    const found = asPerson(person)
    if (typeof found === 'string') return { ok: false, error: found }
    invited.push({ ...found, answer: 'open' })
  }
  // Shapes are unique in a house, so a bot never has the shape of somebody in it.
  const held = heldShapes(present, data, now)
  if (bots.some(({ shape }) => held.has(shape))) return { ok: false, error: 'shape-taken' }
  const invitation: Invitation = {
    from: inviter,
    field,
    ...(world === undefined ? {} : { world: true as const, map: world }),
    ...(world !== undefined && easier === true ? { easier } : {}),
    invited,
    ...(tools === true ? { tools } : {}),
    ...(bots.length === 0
      ? {}
      : { bots: bots.map(({ level, character, shape }) => ({ level, character, shape })) }),
    lapses: now + INVITATION_MS,
  }
  return { ok: true, data: { ...data, invitations: [...data.invitations, invitation] } }
}

/** Somebody answers the invitation they have not answered yet. */
export function answer(data: HouseData, token: string, yes: boolean): Changed {
  const open = (invitation: Invitation) =>
    invitation.invited.some((person) => person.token === token && person.answer === 'open')
  if (!data.invitations.some(open)) return { ok: false, error: 'no-invitation' }
  const answered: Answer = yes ? 'yes' : 'no'
  return {
    ok: true,
    data: {
      ...data,
      invitations: data.invitations.map((invitation) =>
        open(invitation)
          ? {
              ...invitation,
              invited: invitation.invited.map((person) =>
                person.token === token ? { ...person, answer: answered } : person,
              ),
            }
          : invitation,
      ),
    },
  }
}

/**
 * Somebody takes another out of the house, by the id the list shows. Only somebody free can go, so
 * that no invitation and no round changes: they have the house open, since the list only holds
 * somebody who hasn't when they are invited or playing. Answers the token of the browser that goes,
 * or null when nobody in the list has this id (any more).
 */
export function remove(
  present: readonly Present[],
  data: HouseData,
  from: Present,
  id: string,
  now: number,
): { ok: true; token: string | null } | { ok: false; error: HouseErrorCode } {
  const person = everyone(present, data, now).find((candidate) => candidate.id === id)
  if (!person) return { ok: true, token: null }
  const yourself = person.token === from.member.token
  if (yourself || statusOf(data, person.token, now) !== 'free') {
    return { ok: false, error: 'not-free' }
  }
  return { ok: true, token: person.token }
}

/** Who plays when an invitation is over: the one who invited, then those who said yes. */
export function playersOf(invitation: Invitation): Person[] {
  return [invitation.from, ...invitation.invited.filter(({ answer }) => answer === 'yes')]
}

/**
 * The seats of the room for an invitation that is over: its players (the one who invited first),
 * then its bots in the order of the form. A bot whose shape somebody has taken meanwhile (`held`,
 * the shapes of the house) gets the first shape that nobody has, in the house or among the bots.
 */
export function seatsOf(invitation: Invitation, held: ReadonlySet<ShapeId>): HouseRoomSeat[] {
  const people = playersOf(invitation).map(({ token, name, shape }) => ({ token, name, shape }))
  const bots = invitation.bots ?? []
  const taken = new Set([...held, ...people.map(({ shape }) => shape)])
  const seated: HouseRoomSeat[] = [...people]
  for (const [index, { level, character, shape }] of bots.entries()) {
    const later = bots.slice(index + 1).map((bot) => bot.shape)
    const free = taken.has(shape) ? firstFreeShape(new Set([...taken, ...later])) : shape
    taken.add(free)
    seated.push({ ai: { level, character }, shape: free })
  }
  return seated
}

/**
 * The invitations that are over, because everybody has answered or the minute is up: a room is
 * made for those with at least two players (`start`), the others are off. The house keeps only the
 * invitations that are still running.
 */
export function settle(
  data: HouseData,
  now: number,
): { data: HouseData; start: Invitation[]; off: Invitation[] } {
  const done = (invitation: Invitation) =>
    invitation.lapses <= now || invitation.invited.every(({ answer }) => answer !== 'open')
  const over = data.invitations.filter(done)
  return {
    data: { ...data, invitations: data.invitations.filter((invitation) => !done(invitation)) },
    start: over.filter((invitation) => playersOf(invitation).length >= 2),
    off: over.filter((invitation) => playersOf(invitation).length < 2),
  }
}

/**
 * The map of the world an invitation or a game is for, or none for one game: one kept before
 * worlds had a map (#182) is Europe.
 */
export function mapOf(of: { world?: true; map?: MapId }): MapId | undefined {
  return of.world === true ? (of.map ?? DEFAULT_MAP) : undefined
}

/** What a game keeps of the world it is for: nothing for one game. */
function worldOf(of: { world?: true; map?: MapId }): { world?: true; map?: MapId } {
  const map = mapOf(of)
  return map === undefined ? {} : { world: true, map }
}

/**
 * The room for an invitation is made, with these bots (their shapes in seat order): its first round
 * is being played.
 */
export function gameMade(
  data: HouseData,
  invitation: Invitation,
  room: string,
  now: number,
  bots: readonly ShapeId[] = [],
): HouseData {
  const game: HouseGame = {
    room,
    field: invitation.field,
    ...worldOf(invitation),
    round: 0,
    players: playersOf(invitation),
    ...(bots.length === 0 ? {} : { bots: [...bots] }),
    heard: now,
  }
  return { ...data, games: [...data.games, game].slice(-GAMES_KEPT) }
}

/**
 * A room of the house says a round is over, that the next one has started, who watches it, that a
 * guest has a seat from the next round, or that the archive has one of its games. A guest or a new
 * player gets the id they have in the list (`idOf`, from the people who have the house open), or
 * keeps the one they had as a guest; a guest's shape counts only when nobody else in the house has
 * it, since the shapes of a house are unique.
 */
export function reported(
  data: HouseData,
  room: string,
  report: RoomReport,
  now: number,
  present: readonly Present[] = [],
  idOf: (token: string) => string = (token) => token,
): HouseData {
  if (report.kind === 'kept') return { ...data, played: (data.played ?? 0) + 1 }
  const game = data.games.find((candidate) => candidate.room === room)
  if (!game) return data
  const guests = game.guests ?? []
  const named = (person: ReportedPerson): Watcher => {
    const before = [...guests, ...game.players].find(({ token }) => token === person.token)
    const others = occupants(present, data, now).filter(({ token }) => token !== person.token)
    const shape =
      person.shape !== undefined &&
      !others.some((other) => other.shape === person.shape) &&
      !botShapes(data, now).includes(person.shape)
        ? person.shape
        : undefined
    return {
      token: person.token,
      id: before?.id ?? idOf(person.token),
      name: person.name,
      ...(shape === undefined ? {} : { shape }),
    }
  }
  const changed = ((): HouseGame => {
    switch (report.kind) {
      case 'over':
        return { ...game, round: report.round, over: { winner: report.winner }, heard: now }
      case 'world':
        return { ...game, worldId: report.world, heard: now }
      case 'started':
        return {
          room: game.room,
          field: game.field,
          ...worldOf(game),
          round: report.round,
          players: game.players.filter((player) => report.playing.includes(player.token)),
          // Bots never leave a room.
          ...(game.bots === undefined ? {} : { bots: game.bots }),
          guests,
          heard: now,
        }
      case 'guests':
        return { ...game, guests: report.guests.map(named), heard: now }
      case 'seated': {
        const { shape, ...person } = named(report.person)
        // Without a shape that is theirs in the house they can't sit down in a game of it.
        if (shape === undefined) return game
        return {
          ...game,
          players: [
            ...game.players.filter(({ token }) => token !== person.token),
            { ...person, shape },
          ],
          guests: guests.filter(({ token }) => token !== person.token),
          heard: now,
        }
      }
    }
  })()
  return {
    ...data,
    games: data.games.map((candidate) => (candidate === game ? changed : candidate)),
  }
}

/**
 * The house as the one on socket `you` sees it: everybody once, with a number after a name that
 * somebody before them has, what each is doing, the invitation this person is part of and the room
 * of the round they play.
 */
export function stateFor(
  present: readonly Present[],
  you: string,
  code: string,
  data: HouseData = EMPTY_HOUSE,
  now = 0,
): HouseState {
  const people = everyone(present, data, now)
  const mine = present.find(({ id }) => id === you)?.member.token
  const numbers = nameNumbers(people.map(({ name }) => name))
  const idOf = (person: Watcher) =>
    people.find(({ token }) => token === person.token)?.id ?? person.id

  const invitation = data.invitations.find(
    (candidate) =>
      candidate.from.token === mine ||
      candidate.invited.some((person) => person.token === mine && person.answer !== 'no'),
  )
  const room = data.games.findLast(
    (game) => isRunning(game, now) && game.players.some((player) => player.token === mine),
  )?.room

  // The worlds its people started, which the room has made (`worldId`), newest first.
  const worlds = data.games
    .flatMap((game) =>
      game.worldId === undefined
        ? []
        : [
            {
              id: game.worldId,
              map: game.map ?? DEFAULT_MAP,
              field: { ...game.field },
              players: game.players.map(({ token, name, shape }) => {
                // The number the house gives this name now, while the person is in its list.
                const number = numbers[people.findIndex((person) => person.token === token)]
                return { name, ...(number === undefined ? {} : { number }), shape }
              }),
            },
          ],
    )
    .toReversed()
    .slice(0, WORLDS_SHOWN)

  const between = data.games
    .filter((game) => isLive(game, now) && game.over !== undefined)
    .toReversed()
    .flatMap((game) => (game.bots === undefined || game.bots.length === 0 ? [] : [[...game.bots]]))

  return {
    type: 'state',
    code,
    // The socket of this browser that is in the list, which is this one unless there are two.
    you: people.find(({ token }) => token === mine)?.id ?? you,
    members: people.map(({ id, token, name, shape }, index) => {
      const number = numbers[index]
      return {
        id,
        name,
        ...(number === undefined ? {} : { number }),
        ...(shape === undefined ? {} : { shape }),
        status: statusOf(data, token, now),
      }
    }),
    ...(invitation === undefined
      ? {}
      : {
          invitation: {
            from: idOf(invitation.from),
            field: { ...invitation.field },
            ...(invitation.world === true
              ? {
                  world: true as const,
                  map: invitation.map ?? DEFAULT_MAP,
                  ...(invitation.easier === true ? { easier: true as const } : {}),
                }
              : {}),
            people: invitation.invited.map((person) => ({
              id: idOf(person),
              answer: person.answer,
            })),
            ...(invitation.tools === undefined ? {} : { tools: invitation.tools }),
            ...(invitation.bots === undefined ? {} : { bots: invitation.bots.length }),
          },
        }),
    ...(room === undefined ? {} : { room }),
    // The lobby of a world has no game to watch.
    games: data.games
      .filter((game) => isRunning(game, now) && game.world !== true)
      .toReversed()
      .map((game) => ({
        room: game.room,
        field: { ...game.field },
        players: game.players.map(idOf),
        guests: (game.guests ?? []).map(idOf),
        ...(game.bots === undefined ? {} : { bots: [...game.bots] }),
      })),
    // The bots of the games between two rounds: their shapes are held, but there is nothing to watch.
    ...(between.length === 0 ? {} : { between }),
    played: data.played ?? 0,
    ...(worlds.length === 0 ? {} : { worlds }),
  }
}
