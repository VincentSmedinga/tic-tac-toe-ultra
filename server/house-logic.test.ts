import { describe, expect, it } from 'vitest'
import { HOUSE_LIMIT } from '../shared/house.ts'
import { SHAPE_IDS } from '../shared/shapes.ts'
import type { ShapeId } from '../shared/shapes.ts'
import {
  EMPTY_HOUSE,
  answer,
  choose,
  gameMade,
  heldShapes,
  invite,
  join,
  mapOf,
  playersOf,
  remove,
  reported,
  seatsOf,
  settle,
  stateFor,
} from './house-logic.ts'
import type { HouseData, Member, Present } from './house-logic.ts'
import { INVITATION_MS } from '../shared/house.ts'
import { EXPIRES_AFTER_MS } from './room-expiry.ts'

function person(id: string, name: string, shape?: ShapeId, since = 0): Present {
  return { id, member: { token: `token-${id}`, name, ...(shape ? { shape } : {}), since } }
}

function joined(result: ReturnType<typeof join>): Member {
  if (!result.ok) throw new Error(result.error)
  return result.member
}

describe('coming into a house', () => {
  it('gives the shape of last time when nobody has it', () => {
    const member = joined(join([], 'token-a', 'Anna', 'heart', 5))
    expect(member).toEqual({ token: 'token-a', name: 'Anna', shape: 'heart', since: 5 })
  })

  it('gives no shape when somebody else in the house has it', () => {
    const member = joined(join([person('b', 'Bas', 'heart')], 'token-a', 'Anna', 'heart', 5))
    expect(member.shape).toBeUndefined()
  })

  it('keeps the place and the shape of a browser that is there already, with its new name', () => {
    const before = person('a', 'Anna', 'star', 1)
    const member = joined(join([before], 'token-a', 'Annie', undefined, 9))
    expect(member).toEqual({ token: 'token-a', name: 'Annie', shape: 'star', since: 1 })
  })

  it('is refused when every shape is somebody else’s', () => {
    const full = SHAPE_IDS.map((shape, index) => person(index.toString(), 'Iemand', shape))
    expect(full).toHaveLength(HOUSE_LIMIT)
    expect(join(full, 'token-new', 'Anna', undefined, 1)).toEqual({
      ok: false,
      error: 'house-full',
    })
  })

  it('lets somebody who is there already come in again, also in a full house', () => {
    const full = SHAPE_IDS.map((shape, index) => person(index.toString(), 'Iemand', shape))
    expect(join(full, 'token-0', 'Anna', undefined, 1).ok).toBe(true)
  })
})

describe('choosing a shape', () => {
  it('gives the shape when it is free', () => {
    const anna = person('a', 'Anna')
    expect(choose([anna], anna.member, 'star')).toEqual({
      ok: true,
      member: { ...anna.member, shape: 'star' },
    })
  })

  it('refuses a shape that somebody else in the house has', () => {
    const anna = person('a', 'Anna', 'circle')
    expect(choose([anna, person('b', 'Bas', 'star')], anna.member, 'star')).toEqual({
      ok: false,
      error: 'shape-taken',
    })
  })
})

describe('the house as somebody sees it', () => {
  it('lists everybody in the order they came, with a number for a name that came before', () => {
    const present = [
      person('c', 'anna', undefined, 3),
      person('a', 'Anna', 'heart', 1),
      person('b', 'Bas', 'star', 2),
    ]
    expect(stateFor(present, 'b', '123456')).toEqual({
      type: 'state',
      code: '123456',
      you: 'b',
      members: [
        { id: 'a', name: 'Anna', shape: 'heart', status: 'free' },
        { id: 'b', name: 'Bas', shape: 'star', status: 'free' },
        { id: 'c', name: 'anna', number: 2, status: 'free' },
      ],
      games: [],
      played: 0,
    })
  })

  it('lists a browser with two sockets once', () => {
    const first = person('a', 'Anna', 'heart', 1)
    const second = { id: 'z', member: { ...first.member } }
    const state = stateFor([first, second], 'z', '123456')
    expect(state.members.map(({ id }) => id)).toEqual(['a'])
    expect(state.you).toBe('a')
  })
})

describe('an invitation in a house', () => {
  const anna = person('a', 'Anna', 'heart', 1)
  const bas = person('b', 'Bas', 'star', 2)
  const classic = { width: 3, height: 3, winLength: 3 }

  function invited(): HouseData {
    const result = invite([anna, bas], EMPTY_HOUSE, anna, ['b'], classic, 100)
    if (!result.ok) throw new Error(result.error)
    return result.data
  }

  it('lapses after a minute, and starts the game with those who said yes', () => {
    const data = invited()
    expect(settle(data, 100 + INVITATION_MS - 1).off).toEqual([])
    const { start, off } = settle(data, 100 + INVITATION_MS)
    // Bas didn't answer: Anna alone can't play.
    expect(start).toEqual([])
    expect(off).toHaveLength(1)
  })

  it('keeps the shapes of the people in it, also when they have the house closed', () => {
    const data = invited()
    expect(joined(join([], 'token-c', 'Cor', 'heart', 5, data)).shape).toBeUndefined()
    // Bas comes back and gets his shape again.
    expect(joined(join([anna], 'token-b', 'Bas', undefined, 5, data)).shape).toBe('star')
    expect(stateFor([anna], 'a', '123456', data, 200).members).toEqual([
      { id: 'a', name: 'Anna', shape: 'heart', status: 'inviting' },
      { id: 'b', name: 'Bas', shape: 'star', status: 'invited' },
    ])
  })
})

describe('the map of a world in a house (#182)', () => {
  const anna = person('a', 'Anna', 'heart', 1)
  const bas = person('b', 'Bas', 'star', 2)
  const field = { width: 7, height: 7, winLength: 5 }

  function invitedTo(map: 'europe' | 'asia' | 'eurasia'): HouseData {
    const result = invite([anna, bas], EMPTY_HOUSE, anna, ['b'], field, 100, map)
    if (!result.ok) throw new Error(result.error)
    return result.data
  }

  it('invites to a world on Eurasia, and keeps its map with the game', () => {
    const data = invitedTo('eurasia')
    const invitation = data.invitations[0]
    if (!invitation) throw new Error('no invitation')
    expect(mapOf(invitation)).toBe('eurasia')
    expect(gameMade(data, invitation, 'BCDF', 300).games[0]).toMatchObject({
      world: true,
      map: 'eurasia',
    })
  })

  it('invites to a world in Asia, and keeps its map with the game and its world', () => {
    const data = invitedTo('asia')
    const invitation = data.invitations[0]
    if (!invitation) throw new Error('no invitation')
    expect(stateFor([anna, bas], 'b', '123456', data, 200).invitation).toMatchObject({
      world: true,
      map: 'asia',
    })
    expect(mapOf(invitation)).toBe('asia')
    const made = gameMade(data, invitation, 'BCDF', 300)
    expect(made.games[0]).toMatchObject({ world: true, map: 'asia' })
    const world = reported(made, 'BCDF', { kind: 'world', world: 'a-world' }, 400)
    expect(stateFor([anna, bas], 'a', '123456', world, 500).worlds).toEqual([
      expect.objectContaining({ id: 'a-world', map: 'asia' }),
    ])
  })

  it('reads an invitation and a game kept before maps as a world in Europe', () => {
    const data = invitedTo('europe')
    // As a house kept them before maps: `world` without `map`.
    const old = structuredClone(data)
    const invitation = old.invitations[0]
    if (!invitation) throw new Error('no invitation')
    delete invitation.map
    expect(mapOf(invitation)).toBe('europe')
    expect(stateFor([anna, bas], 'b', '123456', old, 200).invitation?.map).toBe('europe')
    const made = gameMade(old, invitation, 'BCDF', 300)
    const game = made.games[0]
    if (!game) throw new Error('no game')
    delete game.map
    const world = reported(made, 'BCDF', { kind: 'world', world: 'a-world' }, 400)
    expect(stateFor([anna, bas], 'a', '123456', world, 500).worlds?.[0]?.map).toBe('europe')
  })

  it('has no map for one game', () => {
    const result = invite([anna, bas], EMPTY_HOUSE, anna, ['b'], field, 100)
    if (!result.ok) throw new Error(result.error)
    const invitation = result.data.invitations[0]
    if (!invitation) throw new Error('no invitation')
    expect(mapOf(invitation)).toBeUndefined()
    expect(stateFor([anna, bas], 'b', '123456', result.data, 200).invitation).not.toHaveProperty(
      'map',
    )
  })
})

describe('bots in an invitation of a house', () => {
  const anna = person('a', 'Anna', 'heart', 1)
  const bas = person('b', 'Bas', 'star', 2)
  const cor = person('c', 'Cor', 'cross', 3)
  const field = { width: 7, height: 7, winLength: 5 }
  const hard = { level: 'hard', character: 'attacker' } as const
  const medium = { level: 'medium', character: 'balanced' } as const

  it('keeps the bots, and tells the people in the invitation how many there are', () => {
    const bots = [
      { ...hard, shape: 'circle' as const },
      { ...medium, shape: 'square' as const },
    ]
    const result = invite([anna, bas, cor], EMPTY_HOUSE, anna, ['b'], field, 100, undefined, bots)
    if (!result.ok) throw new Error(result.error)
    expect(result.data.invitations[0]?.bots).toEqual(bots)
    expect(stateFor([anna, bas, cor], 'b', '123456', result.data, 100).invitation?.bots).toBe(2)
    // Who isn't in it sees no invitation; without bots it says none.
    expect(stateFor([anna, bas, cor], 'c', '123456', result.data, 100).invitation).toBeUndefined()
    const none = invite([anna, bas], EMPTY_HOUSE, anna, ['b'], field, 100)
    if (!none.ok) throw new Error(none.error)
    expect(stateFor([anna, bas], 'b', '123456', none.data, 100).invitation).not.toHaveProperty(
      'bots',
    )
  })

  it('refuses a bot with the shape of somebody in the house, also somebody playing elsewhere', () => {
    const taken = (shape: ShapeId, data: HouseData = EMPTY_HOUSE, present = [anna, bas, cor]) =>
      invite(present, data, anna, ['b'], field, 100, undefined, [{ ...medium, shape }])
    // Cor isn't invited, but has the cross.
    expect(taken('cross')).toEqual({ ok: false, error: 'shape-taken' })
    expect(taken('heart')).toEqual({ ok: false, error: 'shape-taken' })
    expect(taken('circle').ok).toBe(true)
    // Dirk plays a round with the house closed: his shape is his.
    const dirk = person('d', 'Dirk', 'circle', 4)
    const elsewhere = invite([dirk, cor], EMPTY_HOUSE, dirk, ['c'], field, 0)
    if (!elsewhere.ok) throw new Error(elsewhere.error)
    const playing = gameMade(EMPTY_HOUSE, elsewhere.data.invitations[0] ?? fail(), 'BCDF', 0)
    expect(taken('circle', playing, [anna, bas])).toEqual({ ok: false, error: 'shape-taken' })
  })

  it('seats the people first, those who said yes in their order, then the bots in theirs', () => {
    const bots = [
      { ...hard, shape: 'circle' as const },
      { ...medium, shape: 'square' as const },
    ]
    const result = invite(
      [anna, bas, cor],
      EMPTY_HOUSE,
      anna,
      ['c', 'b'],
      field,
      0,
      undefined,
      bots,
    )
    if (!result.ok) throw new Error(result.error)
    const first = answer(result.data, 'token-b', true)
    if (!first.ok) throw new Error(first.error)
    const yes = answer(first.data, 'token-c', true)
    if (!yes.ok) throw new Error(yes.error)
    const [invitation] = settle(yes.data, 0).start
    if (!invitation) throw new Error('no game')
    expect(seatsOf(invitation, new Set(['heart', 'star', 'cross']))).toEqual([
      { token: 'token-a', name: 'Anna', shape: 'heart' },
      { token: 'token-c', name: 'Cor', shape: 'cross' },
      { token: 'token-b', name: 'Bas', shape: 'star' },
      { ai: hard, shape: 'circle' },
      { ai: medium, shape: 'square' },
    ])
    expect(playersOf(invitation)).toHaveLength(3)
  })

  it('gives a bot whose shape was taken meanwhile the first shape nobody has', () => {
    const bots = [
      { ...hard, shape: 'circle' as const },
      { ...medium, shape: 'square' as const },
    ]
    const result = invite([anna, bas], EMPTY_HOUSE, anna, ['b'], field, 0, undefined, bots)
    if (!result.ok) throw new Error(result.error)
    const yes = answer(result.data, 'token-b', true)
    if (!yes.ok) throw new Error(yes.error)
    const [invitation] = yes.data.invitations
    if (!invitation) throw new Error('no invitation')
    // Somebody took the circle: the first free shape, skipping the cross (held) and the square
    // (the other bot's), is the diamond.
    expect(seatsOf(invitation, new Set(['heart', 'star', 'cross', 'circle']))).toEqual([
      { token: 'token-a', name: 'Anna', shape: 'heart' },
      { token: 'token-b', name: 'Bas', shape: 'star' },
      { ai: hard, shape: 'diamond' },
      { ai: medium, shape: 'square' },
    ])
  })

  it('shows the bots of a running game after its people, also after a rematch', () => {
    const result = invite([anna, bas], EMPTY_HOUSE, anna, ['b'], field, 0, undefined, [
      { ...medium, shape: 'circle' },
    ])
    if (!result.ok) throw new Error(result.error)
    const yes = answer(result.data, 'token-b', true)
    if (!yes.ok) throw new Error(yes.error)
    const invitation = yes.data.invitations[0] ?? fail()
    const made = gameMade(EMPTY_HOUSE, invitation, 'BCDF', 0, ['circle'])
    const again = reported(
      made,
      'BCDF',
      { kind: 'started', round: 1, playing: ['token-a', 'token-b'] },
      1,
    )
    expect(stateFor([anna, bas], 'a', '123456', again, 1).games).toEqual([
      { room: 'BCDF', field, players: ['a', 'b'], guests: [], bots: ['circle'] },
    ])
  })
})

describe('the shapes of bots in a game of the house', () => {
  const anna = person('a', 'Anna', 'heart', 1)
  const bas = person('b', 'Bas', 'star', 2)
  const cor = person('c', 'Cor', 'moon', 3)
  const field = { width: 7, height: 7, winLength: 5 }

  /** Anna and Bas play with a bot that has the circle. */
  function playing(): HouseData {
    const result = invite([anna, bas, cor], EMPTY_HOUSE, anna, ['b'], field, 0, undefined, [
      { level: 'medium', character: 'balanced', shape: 'circle' },
    ])
    if (!result.ok) throw new Error(result.error)
    const yes = answer(result.data, 'token-b', true)
    if (!yes.ok) throw new Error(yes.error)
    const invitation = yes.data.invitations[0] ?? fail()
    return gameMade(settle(yes.data, 0).data, invitation, 'BCDF', 0, ['circle'])
  }

  it('are held while the game runs: nobody chooses one or comes in with it', () => {
    const data = playing()
    expect(choose([anna, bas, cor], cor.member, 'circle', data, 1)).toEqual({
      ok: false,
      error: 'shape-taken',
    })
    expect(joined(join([anna, bas], 'token-d', 'Dirk', 'circle', 1, data)).shape).toBeUndefined()
    // Nor does a bot of another game.
    const dirk = person('d', 'Dirk', 'bolt', 4)
    const again = (shape: ShapeId) =>
      invite([anna, bas, cor, dirk], data, cor, ['d'], field, 1, undefined, [
        { level: 'easy', character: 'wild', shape },
      ])
    expect(again('circle')).toEqual({ ok: false, error: 'shape-taken' })
    expect(again('square').ok).toBe(true)
  })

  it('are held between two rounds too: nobody chooses one, comes in with it or brings it as a guest', () => {
    const data = playing()
    const over = reported(data, 'BCDF', { kind: 'over', round: 0, winner: null }, 1)
    expect(over.games[0]?.over).toBeDefined()
    expect(choose([anna, bas, cor], cor.member, 'circle', over, 2)).toEqual({
      ok: false,
      error: 'shape-taken',
    })
    expect(choose([anna, bas, cor], cor.member, 'square', over, 2).ok).toBe(true)
    expect(joined(join([anna, bas], 'token-d', 'Dirk', 'circle', 2, over)).shape).toBeUndefined()
    expect(heldShapes([anna, bas, cor], over, 2).has('circle')).toBe(true)
    // A guest who asks for it watches without it.
    const watching = reported(
      over,
      'BCDF',
      { kind: 'guests', guests: [{ token: 'token-d', name: 'Dirk', shape: 'circle' }] },
      3,
    )
    expect(watching.games[0]?.guests?.[0]?.shape).toBeUndefined()
    // Nor does a bot of another invitation.
    const dirk = person('d', 'Dirk', 'bolt', 4)
    const again = invite([anna, bas, cor, dirk], over, cor, ['d'], field, 2, undefined, [
      { level: 'easy', character: 'wild', shape: 'circle' },
    ])
    expect(again).toEqual({ ok: false, error: 'shape-taken' })
  })

  it('never lets a person and a bot share a shape: a round ends, a rematch starts', () => {
    const over = reported(playing(), 'BCDF', { kind: 'over', round: 0, winner: null }, 1)
    // Cor, who is free, asks for the bot's shape between the rounds and is refused.
    const refused = choose([anna, bas, cor], cor.member, 'circle', over, 2)
    expect(refused).toEqual({ ok: false, error: 'shape-taken' })
    const rematch = reported(
      over,
      'BCDF',
      { kind: 'started', round: 1, playing: ['token-a', 'token-b'] },
      3,
      [anna, bas, cor],
    )
    const game = rematch.games[0] ?? fail()
    const people = [
      ...game.players.map(({ shape }) => shape),
      ...[anna, bas, cor].map(({ member }) => member.shape),
    ]
    expect(people.filter((shape) => shape !== undefined && game.bots?.includes(shape))).toEqual([])
    expect(game.bots).toEqual(['circle'])
  })

  it('are free again when the house has not heard from the game for a day', () => {
    const over = reported(playing(), 'BCDF', { kind: 'over', round: 0, winner: null }, 1)
    expect(choose([anna, bas, cor], cor.member, 'circle', over, EXPIRES_AFTER_MS).ok).toBe(false)
    expect(choose([anna, bas, cor], cor.member, 'circle', over, 1 + EXPIRES_AFTER_MS).ok).toBe(true)
    // Also a game that still runs, but whose room has been silent for a day.
    expect(choose([anna, bas, cor], cor.member, 'circle', playing(), EXPIRES_AFTER_MS).ok).toBe(
      true,
    )
  })

  it('are listed in the state between two rounds, apart from the games to watch', () => {
    const over = reported(playing(), 'BCDF', { kind: 'over', round: 0, winner: null }, 1)
    const running = stateFor([anna, bas, cor], 'c', '123456', playing(), 1)
    expect(running.between).toBeUndefined()
    const resting = stateFor([anna, bas, cor], 'c', '123456', over, 1)
    expect(resting.games).toEqual([])
    expect(resting.between).toEqual([['circle']])
    expect(
      stateFor([anna, bas, cor], 'c', '123456', over, 1 + EXPIRES_AFTER_MS).between,
    ).toBeUndefined()
  })

  it('are never held for a world: its lobby has no bots', () => {
    const data = playing()
    const world = reported(data, 'BCDF', { kind: 'world', world: 'a-world' }, 1)
    expect(heldShapes([anna], world, 2).has('circle')).toBe(false)
  })
})

function fail(): never {
  throw new Error('missing')
}

describe('removing somebody from a house', () => {
  const anna = person('a', 'Anna', 'heart', 1)
  const bas = person('b', 'Bas', 'star', 2)
  const cor = person('c', 'Cor', undefined, 3)
  const everybody = [anna, bas, cor]
  const classic = { width: 3, height: 3, winLength: 3 }
  const notFree = { ok: false, error: 'not-free' }

  function changed(result: ReturnType<typeof invite>): HouseData {
    if (!result.ok) throw new Error(result.error)
    return result.data
  }
  /** Anna has invited Bas, who hasn't answered yet. */
  const invited = changed(invite(everybody, EMPTY_HOUSE, anna, ['b'], classic, 100))

  it('takes out whoever is free, with or without a shape', () => {
    expect(remove(everybody, EMPTY_HOUSE, anna, 'b', 100)).toEqual({ ok: true, token: 'token-b' })
    expect(remove(everybody, EMPTY_HOUSE, anna, 'c', 100)).toEqual({ ok: true, token: 'token-c' })
  })

  it('lets everybody do it, whatever they are doing themselves', () => {
    expect(remove(everybody, invited, anna, 'c', 100)).toEqual({ ok: true, token: 'token-c' })
    expect(remove(everybody, invited, bas, 'c', 100)).toEqual({ ok: true, token: 'token-c' })
  })

  it('refuses to remove yourself', () => {
    expect(remove(everybody, EMPTY_HOUSE, anna, 'a', 100)).toEqual(notFree)
  })

  it('refuses to remove somebody who is inviting, invited or playing', () => {
    expect(remove(everybody, invited, cor, 'a', 100)).toEqual(notFree)
    expect(remove(everybody, invited, cor, 'b', 100)).toEqual(notFree)
    const yes = changed(answer(invited, 'token-b', true))
    const [invitation] = settle(yes, 101).start
    if (!invitation) throw new Error('no game')
    const playing = gameMade(settle(yes, 101).data, invitation, 'BCDF', 101)
    expect(remove(everybody, playing, cor, 'a', 102)).toEqual(notFree)
    expect(remove(everybody, playing, cor, 'b', 102)).toEqual(notFree)
    // Also with the house closed: the list keeps them, under the id they had.
    expect(remove([cor], playing, cor, 'b', 102)).toEqual(notFree)
  })

  it('takes out somebody who answered no, since they are free again', () => {
    const two = changed(invite(everybody, EMPTY_HOUSE, anna, ['b'], classic, 100))
    const no = changed(answer(two, 'token-b', false))
    expect(remove(everybody, no, anna, 'b', 101)).toEqual({ ok: true, token: 'token-b' })
  })

  it('does nothing about an id that is not in the list (any more)', () => {
    expect(remove(everybody, EMPTY_HOUSE, anna, 'z', 100)).toEqual({ ok: true, token: null })
    expect(remove([anna], EMPTY_HOUSE, anna, 'b', 100)).toEqual({ ok: true, token: null })
  })
})
