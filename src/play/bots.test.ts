import { describe, expect, it } from 'vitest'
import { CLASSIC_FIELD } from '../../shared/room.ts'
import {
  addBot,
  botRoom,
  changeBot,
  FIRST_CHOICE,
  MAX_BOTS,
  removeBot,
  takeShape,
  turnOrder,
} from './bots.ts'
import type { BotsChoice } from './bots.ts'
import { botPause, thinkingPause } from './computer.ts'

const BIG = { width: 15, height: 15, winLength: 5 }
const big: BotsChoice = { ...FIRST_CHOICE, field: BIG }

describe('the bots on one screen', () => {
  it('begin with one bot of medium strength, even-handed, with the circle', () => {
    expect(FIRST_CHOICE.bots).toEqual([
      { id: 1, shape: 'circle', level: 'medium', character: 'balanced' },
    ])
  })

  it('add a bot like the last one, with the first shape nobody has', () => {
    const changed = changeBot(big, 1, { level: 'hard', character: 'wild', shape: 'cross' })
    const mine = takeShape(changed, 'square')
    const added = addBot(mine)
    expect(added.bots[1]).toEqual({ id: 2, shape: 'circle', level: 'hard', character: 'wild' })
    expect(addBot(added).bots[2]?.shape).toBe('diamond')
  })

  it('keep the last bot, and remove any other', () => {
    expect(removeBot(big, 1)).toBe(big)
    const three = addBot(addBot(big))
    expect(removeBot(three, 2).bots.map(({ id }) => id)).toEqual([1, 3])
  })

  it('give way when you take the shape of a bot, to the first shape nobody has (yours of before too)', () => {
    const two = addBot(big)
    expect(two.bots.map(({ shape }) => shape)).toEqual(['circle', 'square'])
    const taken = takeShape(two, 'circle')
    expect(taken.yours).toBe('circle')
    expect(taken.bots.map(({ shape }) => shape)).toEqual(['cross', 'square'])
    expect(takeShape(two, 'star').bots).toEqual(two.bots)
  })

  it('play in the order of the list, after you or before you', () => {
    const two = addBot(big)
    expect(turnOrder(two)).toEqual(['cross', 'circle', 'square'])
    expect(turnOrder({ ...two, starts: 'bots' })).toEqual(['circle', 'square', 'cross'])
  })

  it('are four at most', () => {
    let choice = big
    for (let added = 1; added < MAX_BOTS; added++) {
      expect(botRoom(choice)).toMatchObject({ more: MAX_BOTS - added, full: null })
      choice = addBot(choice)
    }
    expect(botRoom(choice)).toEqual({ more: 0, full: 'bots', fieldMax: 12, tooMany: false })
  })

  it('are as many as the field takes, with you, and stay when the field gets smaller', () => {
    const two = addBot(FIRST_CHOICE)
    expect(botRoom(FIRST_CHOICE)).toEqual({ more: 1, full: null, fieldMax: 3, tooMany: false })
    expect(botRoom(two)).toEqual({ more: 0, full: 'field', fieldMax: 3, tooMany: false })
    const four = addBot(addBot(addBot(big)))
    expect(botRoom({ ...four, field: CLASSIC_FIELD })).toEqual({
      more: 0,
      full: 'field',
      fieldMax: 3,
      tooMany: true,
    })
  })
})

describe('the pause of a bot', () => {
  const config = { width: 3, height: 3, winLength: 3, players: ['cross', 'circle'] }

  it('is shorter on nine cells than on a bigger field, and never twice the same', () => {
    const bigger = { ...config, width: 7, height: 7 }
    expect(thinkingPause(config, 0)).toBe(600)
    expect(thinkingPause(config, 1)).toBe(1000)
    expect(thinkingPause(bigger, 0)).toBe(900)
    expect(thinkingPause(bigger, 1)).toBe(1300)
  })

  it('is that of before for the first bot after you, and 0.5 to 0.7 seconds after a bot', () => {
    expect(botPause(config, false, 0.5)).toBe(thinkingPause(config, 0.5))
    expect(botPause(config, true, 0)).toBe(500)
    expect(botPause(config, true, 1)).toBe(700)
  })
})
