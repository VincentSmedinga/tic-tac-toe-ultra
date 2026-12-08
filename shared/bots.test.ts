import { describe, expect, it } from 'vitest'
import { botPause, firstFreeShape, hasCharacters, playedAs, thinkingPause } from './bots.ts'

describe('the shape of a new bot', () => {
  it('is the first one in the order of the shapes that nobody has', () => {
    expect(firstFreeShape(new Set())).toBe('cross')
    expect(firstFreeShape(new Set(['cross', 'square']))).toBe('circle')
    expect(firstFreeShape(new Set(['cross', 'circle']))).toBe('square')
  })
})

describe('a bot on a small field', () => {
  it('has no character to choose, and plays even-handed', () => {
    const classic = { width: 3, height: 3 }
    const bigger = { width: 5, height: 5 }
    expect(hasCharacters(classic)).toBe(false)
    expect(hasCharacters(bigger)).toBe(true)
    expect(playedAs({ level: 'hard', character: 'wild' }, classic)).toEqual({
      level: 'hard',
      character: 'balanced',
    })
    expect(playedAs({ level: 'hard', character: 'wild' }, bigger)).toEqual({
      level: 'hard',
      character: 'wild',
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
