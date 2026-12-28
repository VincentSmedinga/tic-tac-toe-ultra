import { describe, expect, it } from 'vitest'
import type { HouseServerMessage, HouseState } from '../shared/house-protocol.ts'
import { INVITATION_MS } from '../shared/house.ts'
import { EMPTY_HOUSE } from './house-logic.ts'
import type { HouseData, Member } from './house-logic.ts'
import type { MapId } from '../shared/world/maps.ts'
import type { HouseRoomSeat } from './room-logic.ts'
import { CLOSE_REMOVED, HouseSession } from './house-session.ts'
import type { HouseHost } from './house-session.ts'
import { CLOSE_REPLACED } from './room-session.ts'

interface FakeSocket {
  id: string
  member: Member | null
  open: boolean
  sent: HouseServerMessage[]
}

/** A house without Cloudflare: sockets in a list, and a clock that moves on with every message. */
function fakeHouse() {
  const sockets: FakeSocket[] = []
  const closed: { id: string; code: number }[] = []
  let time = 0
  let touched = 0
  let data: HouseData = EMPTY_HOUSE
  const rooms: {
    field: unknown
    seats: HouseRoomSeat[]
    world: MapId | undefined
    tools?: true
    easier?: true
  }[] = []
  let roomsFail = false
  let ids = 0
  const known = new Set<string>()
  const host: HouseHost = {
    code: '123456',
    sockets: () => sockets.map(({ id, member, open }) => ({ id, member, open })),
    attach: (id, member) => {
      const socket = sockets.find((s) => s.id === id)
      if (socket) socket.member = member
    },
    send: (id, message) => {
      sockets.find((s) => s.id === id)?.sent.push(message)
    },
    close: (id, code) => {
      closed.push({ id, code })
      const socket = sockets.find((s) => s.id === id)
      if (socket) socket.open = false
    },
    touch: () => {
      touched += 1
    },
    now: () => (time += 1),
    load: () => data,
    save: (next) => {
      data = next
    },
    makeRoom: (field, seats, world, tools, easier) => {
      if (roomsFail) return Promise.resolve(null)
      rooms.push({
        field,
        seats,
        world,
        ...(tools === undefined ? {} : { tools }),
        ...(easier === undefined ? {} : { easier }),
      })
      return Promise.resolve(`BCD${'FGHJKLMNPQRSTVWXZ'[rooms.length - 1] ?? 'Z'}`)
    },
    newId: () => `new-${(ids += 1).toString()}`,
    know: (token) => {
      known.add(token)
      return Promise.resolve()
    },
    forget: (token) => {
      known.delete(token)
      return Promise.resolve()
    },
  }
  const session = new HouseSession(host)
  const connect = (id: string) => {
    const socket: FakeSocket = { id, member: null, open: true, sent: [] }
    sockets.push(socket)
    return socket
  }
  const say = (socket: FakeSocket, message: unknown) =>
    session.message(socket.id, JSON.stringify(message))
  const lastState = (socket: FakeSocket) =>
    socket.sent.filter((m): m is HouseState => m.type === 'state').at(-1)
  return {
    session,
    connect,
    say,
    lastState,
    closed,
    rooms,
    touches: () => touched,
    known,
    data: () => data,
    later: (ms: number) => {
      time += ms
    },
    failRooms: () => {
      roomsFail = true
    },
  }
}

const tokenA = 'aaaaaaaaaaaaaaaa'
const tokenB = 'bbbbbbbbbbbbbbbb'

describe('a house', () => {
  it('tells everybody who is there when somebody comes in', async () => {
    const house = fakeHouse()
    const anna = house.connect('1')
    const bas = house.connect('2')
    await house.say(anna, { type: 'join', token: tokenA, name: 'Anna', shape: 'heart' })
    await house.say(bas, { type: 'join', token: tokenB, name: 'Bas', shape: 'heart' })
    expect(house.lastState(anna)?.members).toEqual([
      { id: '1', name: 'Anna', shape: 'heart', status: 'free' },
      { id: '2', name: 'Bas', status: 'free' },
    ])
    expect(house.lastState(bas)?.you).toBe('2')
    expect(house.touches()).toBe(2)
  })

  it('lets somebody choose a free shape, and refuses one that is taken', async () => {
    const house = fakeHouse()
    const anna = house.connect('1')
    const bas = house.connect('2')
    await house.say(anna, { type: 'join', token: tokenA, name: 'Anna', shape: 'heart' })
    await house.say(bas, { type: 'join', token: tokenB, name: 'Bas' })
    await house.say(bas, { type: 'choose', shape: 'heart' })
    expect(bas.sent.at(-1)).toEqual({ type: 'error', error: 'shape-taken' })
    await house.say(bas, { type: 'choose', shape: 'star' })
    expect(house.lastState(anna)?.members[1]?.shape).toBe('star')
  })

  it('refuses a message from somebody who has not come in, and a message it cannot read', async () => {
    const house = fakeHouse()
    const socket = house.connect('1')
    await house.say(socket, { type: 'choose', shape: 'star' })
    expect(socket.sent.at(-1)).toEqual({ type: 'error', error: 'not-joined' })
    await house.session.message('1', 'nonsense')
    expect(socket.sent.at(-1)).toEqual({ type: 'error', error: 'invalid-message' })
  })

  it('closes the old socket of a browser that comes in on a new one, and keeps its shape', async () => {
    const house = fakeHouse()
    const first = house.connect('1')
    await house.say(first, { type: 'join', token: tokenA, name: 'Anna', shape: 'heart' })
    const second = house.connect('2')
    await house.say(second, { type: 'join', token: tokenA, name: 'Anna' })
    expect(house.closed).toEqual([{ id: '1', code: CLOSE_REPLACED }])
    expect(house.lastState(second)?.members).toEqual([
      { id: '2', name: 'Anna', shape: 'heart', status: 'free' },
    ])
  })

  it('leaves out somebody whose socket went away, and starts its day again', async () => {
    const house = fakeHouse()
    const anna = house.connect('1')
    const bas = house.connect('2')
    await house.say(anna, { type: 'join', token: tokenA, name: 'Anna' })
    await house.say(bas, { type: 'join', token: tokenB, name: 'Bas' })
    bas.open = false
    house.session.closed()
    expect(house.lastState(anna)?.members.map(({ name }) => name)).toEqual(['Anna'])
    expect(house.touches()).toBe(3)
  })
})

const tokenC = 'cccccccccccccccc'
const CLASSIC = { width: 3, height: 3, winLength: 3 }

/** Anna, Bas and Cor in a house, each with a shape. */
async function family() {
  const house = fakeHouse()
  const anna = house.connect('1')
  const bas = house.connect('2')
  const cor = house.connect('3')
  await house.say(anna, { type: 'join', token: tokenA, name: 'Anna', shape: 'heart' })
  await house.say(bas, { type: 'join', token: tokenB, name: 'Bas', shape: 'star' })
  await house.say(cor, { type: 'join', token: tokenC, name: 'Cor', shape: 'moon' })
  return { house, anna, bas, cor }
}

const statuses = (state: HouseState | undefined) =>
  state?.members.map(({ name, status }) => `${name} ${status}`)

describe('an invitation', () => {
  it('makes the one who invites inviting and the others invited, and shows each how it goes', async () => {
    const { house, anna, bas, cor } = await family()
    await house.say(anna, { type: 'invite', people: ['2', '3'], field: CLASSIC })
    expect(statuses(house.lastState(cor))).toEqual(['Anna inviting', 'Bas invited', 'Cor invited'])
    expect(house.lastState(bas)?.invitation).toEqual({
      from: '1',
      field: CLASSIC,
      people: [
        { id: '2', answer: 'open' },
        { id: '3', answer: 'open' },
      ],
    })
    await house.say(bas, { type: 'answer', yes: false })
    expect(house.lastState(cor)?.invitation?.people[0]).toEqual({ id: '2', answer: 'no' })
    // Who said no is free again, and no longer sees the invitation.
    expect(house.lastState(bas)?.invitation).toBeUndefined()
    expect(statuses(house.lastState(bas))).toEqual(['Anna inviting', 'Bas free', 'Cor invited'])
  })

  it('is refused for somebody who is not free or has no shape, and for an id nobody has', async () => {
    const { house, anna, bas, cor } = await family()
    const dirk = house.connect('4')
    await house.say(dirk, { type: 'join', token: 'dddddddddddddddd', name: 'Dirk' })
    await house.say(anna, { type: 'invite', people: ['4'], field: CLASSIC })
    expect(anna.sent.at(-1)).toEqual({ type: 'error', error: 'shape-needed' })
    await house.say(anna, { type: 'invite', people: ['9'], field: CLASSIC })
    expect(anna.sent.at(-1)).toEqual({ type: 'error', error: 'not-free' })
    await house.say(anna, { type: 'invite', people: ['2'], field: CLASSIC })
    await house.say(cor, { type: 'invite', people: ['2'], field: CLASSIC })
    expect(cor.sent.at(-1)).toEqual({ type: 'error', error: 'not-free' })
    await house.say(bas, { type: 'invite', people: ['3'], field: CLASSIC })
    expect(bas.sent.at(-1)).toEqual({ type: 'error', error: 'not-free' })
    // Nobody can change shape while invited: the room is played with the shape of the invitation.
    await house.say(bas, { type: 'choose', shape: 'anchor' })
    expect(bas.sent.at(-1)).toEqual({ type: 'error', error: 'not-free' })
  })

  it('refuses an answer from somebody who has no invitation, or answered already', async () => {
    const { house, anna, bas } = await family()
    await house.say(bas, { type: 'answer', yes: true })
    expect(bas.sent.at(-1)).toEqual({ type: 'error', error: 'no-invitation' })
    await house.say(anna, { type: 'invite', people: ['2', '3'], field: CLASSIC })
    await house.say(bas, { type: 'answer', yes: true })
    await house.say(bas, { type: 'answer', yes: false })
    expect(bas.sent.at(-1)).toEqual({ type: 'error', error: 'no-invitation' })
  })

  it('makes the room once everybody has answered, with those who said yes, and sends them there', async () => {
    const { house, anna, bas, cor } = await family()
    await house.say(anna, { type: 'invite', people: ['2', '3'], field: CLASSIC })
    await house.say(bas, { type: 'answer', yes: true })
    expect(house.rooms).toEqual([])
    await house.say(cor, { type: 'answer', yes: false })
    expect(house.rooms).toEqual([
      {
        field: CLASSIC,
        world: undefined,
        seats: [
          { token: tokenA, name: 'Anna', shape: 'heart' },
          { token: tokenB, name: 'Bas', shape: 'star' },
        ],
      },
    ])
    expect(house.lastState(anna)?.room).toBe('BCDF')
    expect(house.lastState(bas)?.room).toBe('BCDF')
    expect(house.lastState(cor)?.room).toBeUndefined()
    expect(statuses(house.lastState(cor))).toEqual(['Anna playing', 'Bas playing', 'Cor free'])
  })

  it('starts after a minute with those who said yes, when the alarm comes', async () => {
    const { house, anna, bas } = await family()
    await house.say(anna, { type: 'invite', people: ['2', '3'], field: CLASSIC })
    await house.say(bas, { type: 'answer', yes: true })
    await house.session.settle()
    expect(house.rooms).toEqual([])
    house.later(INVITATION_MS)
    await house.session.settle()
    expect(house.rooms[0]?.seats.map((seat) => ('name' in seat ? seat.name : 'bot'))).toEqual([
      'Anna',
      'Bas',
    ])
    expect(house.data().invitations).toEqual([])
  })

  it('is off when nobody said yes, and the one who invited hears so', async () => {
    const { house, anna, bas, cor } = await family()
    await house.say(anna, { type: 'invite', people: ['2'], field: CLASSIC })
    await house.say(bas, { type: 'answer', yes: false })
    expect(house.rooms).toEqual([])
    expect(anna.sent).toContainEqual({ type: 'error', error: 'invitation-off' })
    expect(cor.sent).not.toContainEqual({ type: 'error', error: 'invitation-off' })
    expect(statuses(house.lastState(anna))).toEqual(['Anna free', 'Bas free', 'Cor free'])
  })

  it('tells the players when the room could not be made', async () => {
    const { house, anna, bas } = await family()
    house.failRooms()
    await house.say(anna, { type: 'invite', people: ['2'], field: CLASSIC })
    await house.say(bas, { type: 'answer', yes: true })
    expect(anna.sent.at(-1)).toEqual({ type: 'error', error: 'no-room' })
    expect(bas.sent.at(-1)).toEqual({ type: 'error', error: 'no-room' })
    expect(statuses(house.lastState(anna))).toEqual(['Anna free', 'Bas free', 'Cor free'])
  })
})

describe('bots in an invitation', () => {
  const big = { width: 7, height: 7, winLength: 5 }
  const bot = (shape: 'circle' | 'square' | 'moon') =>
    ({ level: 'hard', character: 'wild', shape }) as const

  it('makes the room with the people who said yes and then the bots, in the order of the form', async () => {
    const { house, anna, bas, cor } = await family()
    await house.say(anna, {
      type: 'invite',
      people: ['3', '2'],
      field: big,
      bots: [bot('square'), bot('circle')],
    })
    expect(house.lastState(bas)?.invitation?.bots).toBe(2)
    await house.say(bas, { type: 'answer', yes: true })
    await house.say(cor, { type: 'answer', yes: true })
    expect(house.rooms).toEqual([
      {
        field: big,
        world: undefined,
        seats: [
          { token: tokenA, name: 'Anna', shape: 'heart' },
          { token: tokenC, name: 'Cor', shape: 'moon' },
          { token: tokenB, name: 'Bas', shape: 'star' },
          { ai: { level: 'hard', character: 'wild' }, shape: 'square' },
          { ai: { level: 'hard', character: 'wild' }, shape: 'circle' },
        ],
      },
    ])
    // The bots are never in the list of the house; its games name them by their shapes.
    expect(statuses(house.lastState(anna))).toEqual(['Anna playing', 'Bas playing', 'Cor playing'])
    expect(house.lastState(anna)?.games).toEqual([
      {
        room: 'BCDF',
        field: big,
        players: ['1', '3', '2'],
        guests: [],
        bots: ['square', 'circle'],
      },
    ])
  })

  it('is off when nobody said yes, bots or not', async () => {
    const { house, anna, bas } = await family()
    await house.say(anna, { type: 'invite', people: ['2'], field: big, bots: [bot('circle')] })
    await house.say(bas, { type: 'answer', yes: false })
    expect(house.rooms).toEqual([])
    expect(anna.sent).toContainEqual({ type: 'error', error: 'invitation-off' })
    expect(statuses(house.lastState(anna))).toEqual(['Anna free', 'Bas free', 'Cor free'])
  })

  it('refuses a bot with the shape of somebody in the house', async () => {
    const { house, anna } = await family()
    await house.say(anna, { type: 'invite', people: ['2'], field: big, bots: [bot('moon')] })
    expect(anna.sent.at(-1)).toEqual({ type: 'error', error: 'shape-taken' })
    expect(house.data().invitations).toEqual([])
  })

  it('gives a bot whose shape somebody took meanwhile the first shape nobody has', async () => {
    const { house, anna, bas, cor } = await family()
    await house.say(anna, { type: 'invite', people: ['2'], field: big, bots: [bot('circle')] })
    // Cor isn't invited, and is free to take the circle.
    await house.say(cor, { type: 'choose', shape: 'circle' })
    expect(cor.sent.at(-1)?.type).toBe('state')
    await house.say(bas, { type: 'answer', yes: true })
    expect(house.rooms[0]?.seats.at(-1)).toEqual({
      ai: { level: 'hard', character: 'wild' },
      shape: 'cross',
    })
    expect(house.lastState(anna)?.games?.[0]?.bots).toEqual(['cross'])
  })

  it('holds the bots of a game between two rounds, and tells the house', async () => {
    const { house, anna, bas, cor } = await family()
    await house.say(anna, { type: 'invite', people: ['2'], field: big, bots: [bot('circle')] })
    await house.say(bas, { type: 'answer', yes: true })
    house.session.report('BCDF', { kind: 'over', round: 0, winner: null })
    // Nothing to watch any more, but the bot's shape is still taken.
    expect(house.lastState(cor)?.games).toEqual([])
    expect(house.lastState(cor)?.between).toEqual([['circle']])
    await house.say(cor, { type: 'choose', shape: 'circle' })
    expect(cor.sent.at(-1)).toEqual({ type: 'error', error: 'shape-taken' })
    // The rematch brings the bot back, and the shape is still its own.
    house.session.report('BCDF', { kind: 'started', round: 1, playing: ['token-a', 'token-b'] })
    expect(house.lastState(cor)?.between).toBeUndefined()
    expect(house.lastState(cor)?.games?.[0]?.bots).toEqual(['circle'])
  })
})

describe('an invitation to a world', () => {
  const WORLD_FIELD = { width: 7, height: 7, winLength: 5 }

  it('says it is a world, to everybody it is for', async () => {
    const { house, anna, bas, cor } = await family()
    await house.say(anna, { type: 'invite', people: ['2', '3'], field: WORLD_FIELD, world: true })
    for (const socket of [anna, bas, cor]) {
      expect(house.lastState(socket)?.invitation?.world).toBe(true)
    }
    // An invitation to one game says nothing of a world.
    const other = await family()
    await other.house.say(other.anna, { type: 'invite', people: ['2'], field: WORLD_FIELD })
    expect(other.house.lastState(other.bas)?.invitation).not.toHaveProperty('world')
  })

  it('is refused on a small field, and sends nothing', async () => {
    const { house, anna, bas } = await family()
    await house.say(anna, { type: 'invite', people: ['2'], field: CLASSIC, world: true })
    expect(anna.sent.at(-1)).toEqual({ type: 'error', error: 'invalid-message' })
    expect(house.lastState(bas)?.invitation).toBeUndefined()
    expect(statuses(house.lastState(bas))).toEqual(['Anna free', 'Bas free', 'Cor free'])
  })

  it('is refused with bots, and sends nothing: the countries are its bots', async () => {
    const { house, anna, bas } = await family()
    await house.say(anna, {
      type: 'invite',
      people: ['2'],
      field: WORLD_FIELD,
      world: true,
      bots: [{ level: 'hard', character: 'wild', shape: 'circle' }],
    })
    expect(anna.sent.at(-1)).toEqual({ type: 'error', error: 'invalid-message' })
    expect(house.data().invitations).toEqual([])
    expect(house.lastState(bas)?.invitation).toBeUndefined()
    expect(statuses(house.lastState(bas))).toEqual(['Anna free', 'Bas free', 'Cor free'])
  })

  it('makes the room for the lobby of a world, with those who said yes', async () => {
    const { house, anna, bas, cor } = await family()
    await house.say(anna, { type: 'invite', people: ['2', '3'], field: WORLD_FIELD, world: true })
    await house.say(bas, { type: 'answer', yes: true })
    await house.say(cor, { type: 'answer', yes: true })
    expect(house.rooms).toEqual([
      {
        field: WORLD_FIELD,
        world: 'europe',
        seats: [
          { token: tokenA, name: 'Anna', shape: 'heart' },
          { token: tokenB, name: 'Bas', shape: 'star' },
          { token: 'cccccccccccccccc', name: 'Cor', shape: 'moon' },
        ],
      },
    ])
    expect(house.lastState(anna)?.room).toBe('BCDF')
    expect(house.data().games[0]?.world).toBe(true)
    // There is no game in a lobby to watch, so it isn't among the games.
    expect(house.lastState(anna)?.games).toEqual([])
  })

  it('invites to a world in Asia, and makes its lobby on Asia (#182)', async () => {
    const { house, anna, bas } = await family()
    await house.say(anna, {
      type: 'invite',
      people: ['2'],
      field: WORLD_FIELD,
      world: true,
      map: 'asia',
    })
    // Who is invited sees which map before they answer.
    expect(house.lastState(bas)?.invitation).toMatchObject({ world: true, map: 'asia' })
    await house.say(bas, { type: 'answer', yes: true })
    expect(house.rooms.map(({ world }) => world)).toEqual(['asia'])
    expect(house.data().games[0]).toMatchObject({ world: true, map: 'asia' })
    house.session.report('BCDF', { kind: 'world', world: 'a-world' })
    expect(house.lastState(anna)?.worlds?.[0]).toMatchObject({ id: 'a-world', map: 'asia' })
  })

  it('invites to an easier world: the invitation says it and so does the room it makes', async () => {
    const { house, anna, bas } = await family()
    await house.say(anna, {
      type: 'invite',
      people: ['2'],
      field: WORLD_FIELD,
      world: true,
      easier: true,
    })
    expect(house.lastState(bas)?.invitation).toMatchObject({ world: true, easier: true })
    await house.say(bas, { type: 'answer', yes: true })
    expect(house.rooms[0]).toMatchObject({ world: 'europe', easier: true })
    // Not for one game, and not unless asked for.
    await house.say(anna, { type: 'invite', people: ['2'], field: WORLD_FIELD, easier: true })
    expect(house.lastState(bas)?.invitation).toBeUndefined()
  })

  it('is off, like any invitation, when nobody says yes', async () => {
    const { house, anna, bas } = await family()
    await house.say(anna, { type: 'invite', people: ['2'], field: WORLD_FIELD, world: true })
    await house.say(bas, { type: 'answer', yes: false })
    expect(house.rooms).toEqual([])
    expect(anna.sent).toContainEqual({ type: 'error', error: 'invitation-off' })
  })

  it('makes its players free once the world is made, and sends them to the room no more', async () => {
    const { house, anna, bas, cor } = await family()
    await house.say(anna, { type: 'invite', people: ['2'], field: WORLD_FIELD, world: true })
    await house.say(bas, { type: 'answer', yes: true })
    expect(statuses(house.lastState(cor))).toEqual(['Anna playing', 'Bas playing', 'Cor free'])
    house.session.report('BCDF', { kind: 'world', world: 'a-world' })
    expect(statuses(house.lastState(cor))).toEqual(['Anna free', 'Bas free', 'Cor free'])
    expect(house.lastState(anna)?.room).toBeUndefined()
    expect(house.data().games[0]?.worldId).toBe('a-world')
    // Everybody in the house sees the world in its list, with who plays it.
    expect(house.lastState(cor)?.worlds).toEqual([
      {
        id: 'a-world',
        map: 'europe',
        field: WORLD_FIELD,
        players: [
          { name: 'Anna', shape: 'heart' },
          { name: 'Bas', shape: 'star' },
        ],
      },
    ])
    // They can invite again, to a game or another world.
    await house.say(anna, { type: 'invite', people: ['2'], field: CLASSIC })
    expect(statuses(house.lastState(cor))).toEqual(['Anna inviting', 'Bas invited', 'Cor free'])
  })
})

describe('the worlds of a house', () => {
  const WORLD_FIELD = { width: 7, height: 7, winLength: 5 }

  it('numbers a name in a world as the house does, while the person is in its list', async () => {
    const house = fakeHouse()
    const anna = house.connect('1')
    const second = house.connect('2')
    await house.say(anna, { type: 'join', token: tokenA, name: 'Anna', shape: 'heart' })
    await house.say(second, { type: 'join', token: tokenB, name: 'Anna', shape: 'star' })
    await house.say(anna, { type: 'invite', people: ['2'], field: WORLD_FIELD, world: true })
    await house.say(second, { type: 'answer', yes: true })
    house.session.report('BCDF', { kind: 'world', world: 'a-world' })
    expect(house.lastState(anna)?.worlds?.[0]?.players).toEqual([
      { name: 'Anna', shape: 'heart' },
      { name: 'Anna', number: 2, shape: 'star' },
    ])
  })

  it('lists none before a world is made, and only the newest ten after', async () => {
    const { house, anna, bas, cor } = await family()
    await house.say(anna, { type: 'invite', people: ['2'], field: WORLD_FIELD, world: true })
    await house.say(bas, { type: 'answer', yes: true })
    // The lobby isn't a world yet.
    expect(house.lastState(cor)).not.toHaveProperty('worlds')
    house.session.report('BCDF', { kind: 'world', world: 'world-0' })
    for (let index = 1; index <= 11; index++) {
      await house.say(anna, { type: 'invite', people: ['2'], field: WORLD_FIELD, world: true })
      await house.say(bas, { type: 'answer', yes: true })
      const room = house.lastState(anna)?.room ?? ''
      house.session.report(room, { kind: 'world', world: `world-${index.toString()}` })
    }
    const ids = house.lastState(cor)?.worlds?.map(({ id }) => id)
    expect(ids).toHaveLength(10)
    expect(ids?.[0]).toBe('world-11')
    expect(ids?.at(-1)).toBe('world-2')
  })
})

describe('removing somebody', () => {
  const names = (state: HouseState | undefined) => state?.members.map(({ name }) => name)

  it('closes their socket, and the others see them gone and their shape free', async () => {
    const { house, anna, bas, cor } = await family()
    const before = bas.sent.length
    await house.say(anna, { type: 'remove', id: '2' })
    expect(house.closed).toEqual([{ id: '2', code: CLOSE_REMOVED }])
    expect(names(house.lastState(anna))).toEqual(['Anna', 'Cor'])
    expect(names(house.lastState(cor))).toEqual(['Anna', 'Cor'])
    // The removed person hears nothing more, and the house keeps nothing about them.
    expect(bas.sent).toHaveLength(before)
    expect(bas.member).toBeNull()
    expect(JSON.stringify(house.data())).not.toContain(tokenB)
    await house.say(cor, { type: 'choose', shape: 'star' })
    expect(house.lastState(cor)?.members[1]?.shape).toBe('star')
  })

  it('closes every socket of that browser, and nobody else’s', async () => {
    const { house, anna, bas } = await family()
    // A second socket of Bas's browser that is still on its way out.
    const old = house.connect('4')
    old.member = bas.member
    old.open = false
    await house.say(anna, { type: 'remove', id: '2' })
    expect(house.closed.map(({ id }) => id)).toEqual(['2', '4'])
    expect(old.member).toBeNull()
  })

  it('forgets their browser, so a room of the house no longer lets it watch', async () => {
    const { house, anna } = await family()
    expect(house.known.has(tokenB)).toBe(true)
    await house.say(anna, { type: 'remove', id: '2' })
    expect(house.known.has(tokenB)).toBe(false)
    expect(house.known.has(tokenA)).toBe(true)
  })

  it('lets them come in again, as anybody does', async () => {
    const { house, anna } = await family()
    await house.say(anna, { type: 'remove', id: '2' })
    const again = house.connect('5')
    await house.say(again, { type: 'join', token: tokenB, name: 'Bas', shape: 'star' })
    expect(names(house.lastState(anna))).toEqual(['Anna', 'Cor', 'Bas'])
    expect(house.lastState(again)?.members.at(-1)?.shape).toBe('star')
    expect(house.known.has(tokenB)).toBe(true)
  })

  it('is only for somebody who has come in', async () => {
    const { house, anna } = await family()
    const stranger = house.connect('4')
    await house.say(stranger, { type: 'remove', id: '1' })
    expect(stranger.sent).toEqual([{ type: 'error', error: 'not-joined' }])
    expect(house.closed).toEqual([])
    expect(anna.open).toBe(true)
  })

  it('refuses yourself and somebody who is not free, and tells only the sender', async () => {
    const { house, anna, bas, cor } = await family()
    await house.say(anna, { type: 'invite', people: ['2'], field: CLASSIC })
    const data = house.data()
    const heard = [anna.sent.length, bas.sent.length]
    await house.say(cor, { type: 'remove', id: '3' })
    expect(cor.sent.at(-1)).toEqual({ type: 'error', error: 'not-free' })
    await house.say(cor, { type: 'remove', id: '1' })
    await house.say(cor, { type: 'remove', id: '2' })
    expect(cor.sent.slice(-2)).toEqual([
      { type: 'error', error: 'not-free' },
      { type: 'error', error: 'not-free' },
    ])
    expect([anna.sent.length, bas.sent.length]).toEqual(heard)
    expect(house.closed).toEqual([])
    expect(house.data()).toBe(data)
  })

  it('does nothing and says nothing about an id that is not there any more', async () => {
    const { house, anna, bas } = await family()
    const heard = [anna.sent.length, bas.sent.length]
    await house.say(anna, { type: 'remove', id: '9' })
    expect([anna.sent.length, bas.sent.length]).toEqual(heard)
    expect(house.closed).toEqual([])
  })
})

describe('the rooms of a house', () => {
  async function playing() {
    const setup = await family()
    await setup.house.say(setup.anna, { type: 'invite', people: ['2'], field: CLASSIC })
    await setup.house.say(setup.bas, { type: 'answer', yes: true })
    return setup
  }

  it('keeps the players in the list while they play, also when they have the house closed', async () => {
    const { house, anna, bas, cor } = await playing()
    anna.open = false
    bas.open = false
    house.session.closed()
    expect(statuses(house.lastState(cor))).toEqual(['Cor free', 'Anna playing', 'Bas playing'])
    // Their shapes stay theirs while they play.
    await house.say(cor, { type: 'choose', shape: 'heart' })
    expect(cor.sent.at(-1)).toEqual({ type: 'error', error: 'shape-taken' })
  })

  it('makes them free when the round is over, and playing again with a rematch', async () => {
    const { house, anna, cor } = await playing()
    house.session.report('BCDF', { kind: 'over', round: 0, winner: 'heart' })
    expect(statuses(house.lastState(cor))).toEqual(['Anna free', 'Bas free', 'Cor free'])
    expect(house.lastState(anna)?.room).toBeUndefined()
    house.session.report('BCDF', { kind: 'started', round: 1, playing: [tokenA] })
    expect(statuses(house.lastState(cor))).toEqual(['Anna playing', 'Bas free', 'Cor free'])
    expect(house.lastState(anna)?.room).toBe('BCDF')
  })

  it('lists the games being played, with who plays, and leaves out one that is over', async () => {
    const { house, cor } = await playing()
    expect(house.lastState(cor)?.games).toEqual([
      { room: 'BCDF', field: CLASSIC, players: ['1', '2'], guests: [] },
    ])
    house.session.report('BCDF', { kind: 'over', round: 0, winner: null })
    expect(house.lastState(cor)?.games).toEqual([])
  })

  it('shows a guest as watching while the room says so, with the shape of the house', async () => {
    const { house, anna, cor } = await playing()
    house.session.report('BCDF', {
      kind: 'guests',
      guests: [{ token: tokenC, name: 'Cor', shape: 'moon' }],
    })
    expect(statuses(house.lastState(anna))).toEqual(['Anna playing', 'Bas playing', 'Cor watching'])
    expect(house.lastState(anna)?.games?.[0]?.guests).toEqual(['3'])
    // Cor goes to the room, and the house page closes: Cor stays in the list, watching.
    cor.open = false
    house.session.closed()
    expect(statuses(house.lastState(anna))).toEqual(['Anna playing', 'Bas playing', 'Cor watching'])
    expect(house.lastState(anna)?.members.at(-1)).toEqual({
      id: '3',
      name: 'Cor',
      shape: 'moon',
      status: 'watching',
    })
    // Nobody takes the shape of a guest.
    const dirk = house.connect('4')
    await house.say(dirk, { type: 'join', token: 'dddddddddddddddd', name: 'Dirk', shape: 'moon' })
    expect(house.lastState(dirk)?.members.find(({ id }) => id === '4')).toEqual({
      id: '4',
      name: 'Dirk',
      status: 'free',
    })
    house.session.report('BCDF', { kind: 'guests', guests: [] })
    expect(statuses(house.lastState(anna))).toEqual(['Anna playing', 'Bas playing', 'Dirk free'])
  })

  it('gives a guest it never saw a new id, and no shape that somebody in the house has', async () => {
    const { house, anna } = await playing()
    house.session.report('BCDF', {
      kind: 'guests',
      guests: [{ token: 'eeeeeeeeeeeeeeee', name: 'Eva', shape: 'heart' }],
    })
    expect(house.lastState(anna)?.members.at(-1)).toEqual({
      id: 'new-1',
      name: 'Eva',
      status: 'watching',
    })
  })

  it('makes a guest who got a seat a player of the game, from the next round in the list too', async () => {
    const { house, anna, cor } = await playing()
    house.session.report('BCDF', {
      kind: 'guests',
      guests: [{ token: tokenC, name: 'Cor', shape: 'moon' }],
    })
    cor.open = false
    house.session.closed()
    house.session.report('BCDF', {
      kind: 'seated',
      person: { token: tokenC, name: 'Cor', shape: 'moon' },
    })
    house.session.report('BCDF', { kind: 'guests', guests: [] })
    expect(statuses(house.lastState(anna))).toEqual(['Anna playing', 'Bas playing', 'Cor playing'])
    house.session.report('BCDF', { kind: 'over', round: 0, winner: 'heart' })
    house.session.report('BCDF', { kind: 'started', round: 1, playing: [tokenA, tokenB, tokenC] })
    expect(house.lastState(anna)?.games).toEqual([
      { room: 'BCDF', field: CLASSIC, players: ['1', '2', '3'], guests: [] },
    ])
  })

  it('counts the games the archive has, so that the app asks for the played ones again', async () => {
    const { house, cor } = await playing()
    expect(house.lastState(cor)?.played).toBe(0)
    house.session.report('BCDF', { kind: 'kept', gameId: 'abcdefghijklmnop' })
    expect(house.lastState(cor)?.played).toBe(1)
  })

  it('pays no attention to a room it did not make', async () => {
    const { house, cor } = await playing()
    house.session.report('ZZZZ', { kind: 'over', round: 0, winner: null })
    expect(statuses(house.lastState(cor))).toEqual(['Anna playing', 'Bas playing', 'Cor free'])
  })
})

describe('inviting to a game with tools', () => {
  it('tells everybody who is invited, and makes the room with them', async () => {
    const house = fakeHouse()
    const anna = house.connect('1')
    const bas = house.connect('2')
    await house.say(anna, { type: 'join', token: tokenA, name: 'Anna', shape: 'heart' })
    await house.say(bas, { type: 'join', token: tokenB, name: 'Bas', shape: 'star' })
    const field = { width: 7, height: 7, winLength: 5 }
    await house.say(anna, { type: 'invite', people: ['2'], field, tools: true })
    expect(house.lastState(anna)?.invitation?.tools).toBe(true)
    expect(house.lastState(bas)?.invitation?.tools).toBe(true)
    await house.say(bas, { type: 'answer', yes: true })
    expect(house.rooms).toMatchObject([{ field, tools: true }])
  })
})
