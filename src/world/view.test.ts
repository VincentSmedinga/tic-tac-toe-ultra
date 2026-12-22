import { describe, expect, it } from 'vitest'
import { checkAttack } from '../../shared/world/rules.ts'
import { ME, sampleWorld } from './sample.ts'
import {
  mineBordering,
  sortCountries,
  stepTowards,
  viewChoice,
  viewStart,
  viewWorld,
} from './view.ts'
import { WORLD_MAP } from './worldMap.ts'

const levelOf = (code: string) =>
  WORLD_MAP.find((country) => country.code === code)?.level ?? 'easy'

describe('the countries of a world', () => {
  const world = sampleWorld(['BEL'])
  const view = viewWorld(world, WORLD_MAP, ME)

  it('are yours, or a bot country’s, and open when you can attack them', () => {
    expect(view.mine).toEqual(['BEL', 'NLD'])
    expect(view.states.get('NLD')?.holder).toEqual({ kind: 'me' })
    expect(view.states.get('FRA')?.holder).toEqual({ kind: 'bot', country: 'FRA' })
    expect([...view.open].sort()).toEqual(['DEU', 'DNK', 'FRA', 'GBR', 'LUX'])
  })

  it('say why a country can’t be attacked', () => {
    expect(view.states.get('POL')?.open).toBe(false)
    expect(view.states.get('POL')?.blocked).toBe('not-neighbour')
    expect(view.states.get('NLD')?.blocked).toBe('own')
  })

  it('agree with the rules on every country', () => {
    const present = new Set([ME])
    for (const { code } of WORLD_MAP) {
      expect(view.states.get(code)?.open, code).toBe(
        checkAttack(world, WORLD_MAP, ME, code, present).ok,
      )
    }
  })

  it('have a bot country that took one held by the one that took it', () => {
    const taken = {
      ...world,
      owners: { ...world.owners, LUX: { kind: 'bot', country: 'FRA' } },
    } as const
    expect(viewWorld(taken, WORLD_MAP, ME).states.get('LUX')?.holder).toEqual({
      kind: 'bot',
      country: 'FRA',
    })
  })

  it('show the countries of other players with their shape and name', () => {
    const together = {
      ...world,
      players: [
        ...world.players,
        { id: 'ties', shape: 'circle', name: 'Ties', country: 'DEU', lives: 3 },
      ],
      owners: { ...world.owners, DEU: { kind: 'player', id: 'ties' } },
    } as const
    const state = viewWorld(together, WORLD_MAP, ME).states.get('DEU')
    const ties = { kind: 'player', id: 'ties', shape: 'circle', name: 'Ties' }
    expect(state?.holder).toEqual({ ...ties, away: false })
    expect(state?.open).toBe(true)
    // Ties isn't there: the country is locked, and the map draws it as away.
    const locked = viewWorld(together, WORLD_MAP, ME, new Set([ME])).states.get('DEU')
    expect(locked?.blocked).toBe('locked')
    expect(locked?.holder).toEqual({ ...ties, away: true })
  })
})

describe('the countries when choosing where to begin', () => {
  it('are all open but the ones that are taken', () => {
    const view = viewChoice(WORLD_MAP, [{ country: 'DEU', shape: 'circle', name: 'Sanne' }])
    // Not Germany, and not its ten neighbours over land and sea (#258).
    expect(view.open).toHaveLength(36)
    expect(view.states.get('DEU')?.open).toBe(false)
    expect(view.states.get('DEU')?.holder).toMatchObject({ kind: 'player', name: 'Sanne' })
    expect(view.mine).toEqual([])
  })

  it('close the countries that border a country that is taken, over land and over sea (#258)', () => {
    const view = viewChoice(WORLD_MAP, [{ country: 'DEU', shape: 'circle', name: 'Sanne' }])
    for (const code of ['BEL', 'NLD', 'POL', 'SWE']) {
      expect(view.states.get(code)).toMatchObject({
        open: false,
        blocked: 'near',
        near: { country: 'DEU', name: 'Sanne' },
        holder: { kind: 'bot' },
      })
    }
    expect(view.states.get('ESP')).toMatchObject({ open: true, blocked: null })
    expect(view.states.get('ESP')?.near).toBeUndefined()
    // A country that is taken is taken, not near.
    expect(view.states.get('DEU')?.near).toBeUndefined()
  })

  it('leave the countries near a country open for the small map of the lobby', () => {
    const view = viewChoice(WORLD_MAP, [{ country: 'DEU', shape: 'circle', name: 'Sanne' }], false)
    expect(view.open).toHaveLength(46)
    expect(view.states.get('BEL')?.near).toBeUndefined()
  })

  it('open every country when nobody has chosen yet', () => {
    expect(viewChoice(WORLD_MAP).open).toHaveLength(47)
  })
})

describe('the countries of the choose mode of the world screen', () => {
  const taken = [{ country: 'DEU', shape: 'circle', name: 'Sanne' }] as const

  it('say how hard each is to begin in, taken or not', () => {
    const view = viewStart(WORLD_MAP, taken)
    expect(view.states.get('NLD')?.start).toBe('medium')
    expect(view.states.get('DEU')?.start).toBe('easy')
    expect(view.open).toHaveLength(36)
    expect([...view.states.values()].every((state) => state.start !== undefined)).toBe(true)
  })

  it('leave the small maps with the bot levels', () => {
    expect(viewChoice(WORLD_MAP, taken).states.get('NLD')?.start).toBeUndefined()
  })
})

describe('sorting countries', () => {
  const names: Record<string, string> = {
    DEU: 'Duitsland',
    DNK: 'Denemarken',
    LUX: 'Luxemburg',
    GBR: 'Verenigd Koninkrijk',
  }
  const nameOf = (code: string) => names[code] ?? code

  it('puts the easy ones first, then goes by name', () => {
    expect(sortCountries(['DEU', 'GBR', 'LUX', 'DNK'], levelOf, nameOf, 'nl', true)).toEqual([
      'DNK',
      'LUX',
      'GBR',
      'DEU',
    ])
  })

  it('goes by name only when the level doesn’t count', () => {
    expect(sortCountries(['DEU', 'GBR', 'LUX', 'DNK'], levelOf, nameOf, 'nl', false)).toEqual([
      'DNK',
      'DEU',
      'LUX',
      'GBR',
    ])
  })
})

describe('what a country borders', () => {
  it('is the easiest country you can attack that borders it', () => {
    const view = viewWorld(sampleWorld(['BEL']), WORLD_MAP, ME)
    const sorted = sortCountries(view.open, levelOf, (code) => code, 'nl', true)
    // Poland borders Germany (hard) and Denmark (easy, over the sea).
    expect(stepTowards(WORLD_MAP, sorted, 'POL')).toBe('DNK')
    // Nothing you can attack borders Libya.
    expect(stepTowards(WORLD_MAP, sorted, 'LBY')).toBeNull()
  })

  it('lists which of yours it borders', () => {
    expect(mineBordering(WORLD_MAP, ['BEL', 'NLD'], 'FRA')).toEqual(['BEL'])
    expect(mineBordering(WORLD_MAP, ['BEL', 'NLD'], 'DEU')).toEqual(['BEL', 'NLD'])
  })
})
