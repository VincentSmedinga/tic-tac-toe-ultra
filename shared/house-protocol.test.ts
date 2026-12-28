import { describe, expect, it } from 'vitest'
import { nameNumbers } from './house.ts'
import {
  houseCodeSchema,
  parseHouseClientMessage,
  parseHouseServerMessage,
} from './house-protocol.ts'
import { MAX_MESSAGE_LENGTH, MAX_NAME_LENGTH } from './protocol.ts'

const token = 'abcdefghijklmnop'
const parse = (message: unknown) => parseHouseClientMessage(JSON.stringify(message))

describe('the code of a house', () => {
  it('is six digits, a leading zero included', () => {
    expect(houseCodeSchema.safeParse('012345').success).toBe(true)
    expect(houseCodeSchema.safeParse('12345').success).toBe(false)
    expect(houseCodeSchema.safeParse('1234567').success).toBe(false)
    expect(houseCodeSchema.safeParse('BCDF').success).toBe(false)
    expect(houseCodeSchema.safeParse('12a456').success).toBe(false)
  })
})

describe('a message from a person in a house', () => {
  it('joins with a name, and maybe the shape of last time', () => {
    expect(parse({ type: 'join', token, name: ' Anna ' })).toEqual({
      type: 'join',
      token,
      name: 'Anna',
    })
    expect(parse({ type: 'join', token, name: 'Anna', shape: 'star' })).toEqual({
      type: 'join',
      token,
      name: 'Anna',
      shape: 'star',
    })
  })

  it('needs a name to join', () => {
    expect(parse({ type: 'join', token })).toBeNull()
    expect(parse({ type: 'join', token, name: '   ' })).toBeNull()
    expect(parse({ type: 'join', token, name: 'A'.repeat(MAX_NAME_LENGTH + 1) })).toBeNull()
    expect(parse({ type: 'join', token, name: 'An\u0000na' })).toBeNull()
  })

  it('chooses a shape that exists', () => {
    expect(parse({ type: 'choose', shape: 'heart' })).toEqual({ type: 'choose', shape: 'heart' })
    expect(parse({ type: 'choose', shape: 'banana' })).toBeNull()
  })

  it('invites people by their ids to a game on a field that a room accepts', () => {
    const field = { width: 7, height: 7, winLength: 5 }
    expect(parse({ type: 'invite', people: ['b', 'c'], field })).toEqual({
      type: 'invite',
      people: ['b', 'c'],
      field,
    })
    expect(parse({ type: 'invite', people: [], field })).toBeNull()
    expect(parse({ type: 'invite', people: ['b', 'b'], field })).toBeNull()
    expect(parse({ type: 'invite', people: ['b'], field: { ...field, width: 4 } })).toBeNull()
    const twelve = Array.from({ length: 12 }, (_, index) => `p${index.toString()}`)
    const big = { width: 15, height: 15, winLength: 5 }
    expect(parse({ type: 'invite', people: twelve, field: big })).toBeNull()
    expect(parse({ type: 'invite', people: twelve.slice(1), field: big })).not.toBeNull()
  })

  it('invites no more people than the field takes, the one who invites counted', () => {
    const people = (count: number) =>
      Array.from({ length: count }, (_, index) => `p${index.toString()}`)
    const classic = { width: 3, height: 3, winLength: 3 }
    expect(parse({ type: 'invite', people: people(2), field: classic })).not.toBeNull()
    expect(parse({ type: 'invite', people: people(3), field: classic })).toBeNull()
    const field = { width: 7, height: 7, winLength: 5 }
    expect(parse({ type: 'invite', people: people(8), field })).not.toBeNull()
    expect(parse({ type: 'invite', people: people(9), field })).toBeNull()
  })

  it('invites to a world on a field of more than 36 cells, at most eight people in all', () => {
    const people = (count: number) =>
      Array.from({ length: count }, (_, index) => `p${index.toString()}`)
    const field = { width: 7, height: 7, winLength: 5 }
    expect(parse({ type: 'invite', people: ['b'], field, world: true })).toEqual({
      type: 'invite',
      people: ['b'],
      field,
      world: true,
    })
    // Never on 3 × 3, or any other field of 36 cells or fewer; a game on it is no problem.
    const classic = { width: 3, height: 3, winLength: 3 }
    expect(parse({ type: 'invite', people: ['b'], field: classic, world: true })).toBeNull()
    expect(parse({ type: 'invite', people: ['b'], field: classic })).not.toBeNull()
    const six = { width: 6, height: 6, winLength: 4 }
    expect(parse({ type: 'invite', people: ['b'], field: six, world: true })).toBeNull()
    // Eight in all with the one who invites, though the field takes more.
    const big = { width: 15, height: 15, winLength: 5 }
    expect(parse({ type: 'invite', people: people(7), field: big, world: true })).not.toBeNull()
    expect(parse({ type: 'invite', people: people(8), field: big, world: true })).toBeNull()
    expect(parse({ type: 'invite', people: people(8), field: big })).not.toBeNull()
    expect(parse({ type: 'invite', people: ['b'], field, world: false })).toBeNull()
  })

  it('invites sixteen to a world on Eurasia and eight to one on Europe or Asia (#281)', () => {
    const big = { width: 7, height: 7, winLength: 5 }
    const people = (count: number) =>
      Array.from({ length: count }, (_, index) => `p${String(index)}`)
    const on = (others: number, map?: string) =>
      parse({
        type: 'invite',
        people: people(others),
        field: big,
        world: true,
        ...(map ? { map } : {}),
      })
    expect(on(15, 'eurasia')).not.toBeNull()
    expect(on(16, 'eurasia')).toBeNull()
    for (const map of ['europe', 'asia', undefined]) {
      expect(on(7, map)).not.toBeNull()
      expect(on(8, map)).toBeNull()
    }
    // A game still takes the one who invites and at most eleven, and what the field takes.
    expect(
      parse({ type: 'invite', people: people(12), field: { width: 19, height: 19, winLength: 5 } }),
    ).toBeNull()
  })

  it('invites to a world on a map, and names a map only for a world (#182)', () => {
    const field = { width: 7, height: 7, winLength: 5 }
    expect(parse({ type: 'invite', people: ['b'], field, world: true, map: 'asia' })).toEqual({
      type: 'invite',
      people: ['b'],
      field,
      world: true,
      map: 'asia',
    })
    expect(parse({ type: 'invite', people: ['b'], field, world: true, map: 'mars' })).toBeNull()
    expect(
      parse({ type: 'invite', people: ['b'], field, world: true, map: 'eurasia' }),
    ).toMatchObject({ map: 'eurasia' })
    expect(parse({ type: 'invite', people: ['b'], field, map: 'asia' })).toBeNull()
  })

  it('invites up to four bots, each with a shape of its own, counted with the people', () => {
    const people = (count: number) =>
      Array.from({ length: count }, (_, index) => `p${index.toString()}`)
    const bot = (shape: string) => ({ level: 'medium', character: 'balanced', shape })
    const four = [bot('cross'), bot('circle'), bot('square'), bot('diamond')]
    const big = { width: 15, height: 15, winLength: 5 }
    expect(parse({ type: 'invite', people: ['b'], field: big, bots: four })).toEqual({
      type: 'invite',
      people: ['b'],
      field: big,
      bots: four,
    })
    expect(
      parse({ type: 'invite', people: ['b'], field: big, bots: [...four, bot('star')] }),
    ).toBeNull()
    expect(parse({ type: 'invite', people: ['b'], field: big, bots: [] })).toBeNull()
    // Never with bots alone.
    expect(parse({ type: 'invite', people: [], field: big, bots: four })).toBeNull()
    // Each its own shape, and one that exists, and a level and character that exist.
    expect(
      parse({ type: 'invite', people: ['b'], field: big, bots: [bot('cross'), bot('cross')] }),
    ).toBeNull()
    expect(parse({ type: 'invite', people: ['b'], field: big, bots: [bot('banana')] })).toBeNull()
    expect(
      parse({ type: 'invite', people: ['b'], field: big, bots: [{ ...bot('cross'), level: 'x' }] }),
    ).toBeNull()
    // Twelve in all: seven people and four bots, with the one who invites.
    expect(parse({ type: 'invite', people: people(7), field: big, bots: four })).not.toBeNull()
    expect(parse({ type: 'invite', people: people(8), field: big, bots: four })).toBeNull()
    // And no more than the field takes: three on 3 × 3.
    const classic = { width: 3, height: 3, winLength: 3 }
    expect(
      parse({ type: 'invite', people: ['b'], field: classic, bots: [bot('cross')] }),
    ).not.toBeNull()
    expect(
      parse({ type: 'invite', people: people(2), field: classic, bots: [bot('cross')] }),
    ).toBeNull()
    // A world has no bots: the countries are the bots.
    const seven = { width: 7, height: 7, winLength: 5 }
    expect(
      parse({ type: 'invite', people: ['b'], field: seven, world: true, bots: [bot('cross')] }),
    ).toBeNull()
  })

  it('answers yes or no', () => {
    expect(parse({ type: 'answer', yes: true })).toEqual({ type: 'answer', yes: true })
    expect(parse({ type: 'answer', yes: 'maybe' })).toBeNull()
  })

  it('removes somebody by their id', () => {
    expect(parse({ type: 'remove', id: 'b' })).toEqual({ type: 'remove', id: 'b' })
    expect(parse({ type: 'remove' })).toBeNull()
    expect(parse({ type: 'remove', id: '' })).toBeNull()
    expect(parse({ type: 'remove', id: 'a'.repeat(65) })).toBeNull()
  })

  it('is refused when it is no JSON, too long or something else', () => {
    expect(parseHouseClientMessage('{')).toBeNull()
    expect(parseHouseClientMessage(42)).toBeNull()
    expect(parseHouseClientMessage('x'.repeat(MAX_MESSAGE_LENGTH + 1))).toBeNull()
    expect(parse({ type: 'move', x: 0, y: 0 })).toBeNull()
  })
})

describe('a message from the house', () => {
  it('is the state or an error', () => {
    const state = {
      type: 'state',
      code: '123456',
      you: 'a',
      members: [
        { id: 'a', name: 'Anna', shape: 'heart', status: 'free' },
        { id: 'b', name: 'Anna', number: 2, status: 'free' },
      ],
    }
    expect(parseHouseServerMessage(JSON.stringify(state))).toEqual(state)
    const playing = {
      ...state,
      members: [{ id: 'a', name: 'Anna', shape: 'heart', status: 'inviting' }],
      invitation: {
        from: 'a',
        field: { width: 3, height: 3, winLength: 3 },
        people: [{ id: 'b', answer: 'yes' }],
      },
      room: 'BCDF',
    }
    expect(parseHouseServerMessage(JSON.stringify(playing))).toEqual(playing)
    // A field outside the limits of an invitation is read too: only the server holds those.
    const told = {
      ...playing,
      invitation: { ...playing.invitation, field: { width: 24, height: 2, winLength: 12 } },
    }
    expect(parseHouseServerMessage(JSON.stringify(told))).toEqual(told)
    // A world in the list from a house before maps is Europe.
    const world = { id: 'w'.repeat(16), field: { width: 7, height: 7, winLength: 5 }, players: [] }
    expect(parseHouseServerMessage(JSON.stringify({ ...state, worlds: [world] }))).toMatchObject({
      worlds: [{ map: 'europe' }],
    })
    expect(
      parseHouseServerMessage(JSON.stringify({ ...state, worlds: [{ ...world, map: 'asia' }] })),
    ).toMatchObject({ worlds: [{ map: 'asia' }] })
    expect(
      parseHouseServerMessage(JSON.stringify({ type: 'error', error: 'shape-taken' })),
    ).toEqual({ type: 'error', error: 'shape-taken' })
    expect(parseHouseServerMessage(JSON.stringify({ type: 'error', error: 'nope' }))).toBeNull()
  })
})

describe('the numbers after names that people share', () => {
  it('leaves the first without one, and counts the others in the order they came', () => {
    expect(nameNumbers(['Anna', 'Bas', 'anna', 'Anna'])).toEqual([undefined, undefined, 2, 3])
  })
})

describe('an invitation to a game with tools', () => {
  const big = { width: 7, height: 7, winLength: 5 }
  const invite = { type: 'invite', people: ['a'], field: big, tools: true }

  it('is for a field of more than 36 cells, and never for a world', () => {
    expect(parse(invite)).toEqual(invite)
    expect(parse({ ...invite, field: { width: 3, height: 3, winLength: 3 } })).toBeNull()
    expect(parse({ ...invite, world: true })).toBeNull()
  })
})
