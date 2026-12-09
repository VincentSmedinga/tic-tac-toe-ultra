import { describe, expect, it } from 'vitest'
import { HOUSE_LIMIT } from '../shared/house.ts'
import { SHAPE_IDS } from '../shared/shapes.ts'
import type { ShapeId } from '../shared/shapes.ts'
import {
  EMPTY_HOUSE,
  answer,
  choose,
  gameMade,
  invite,
  join,
  remove,
  settle,
  stateFor,
} from './house-logic.ts'
import type { HouseData, Member, Present } from './house-logic.ts'
import { INVITATION_MS } from '../shared/house.ts'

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
