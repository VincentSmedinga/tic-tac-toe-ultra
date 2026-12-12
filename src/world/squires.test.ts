import { describe, expect, it } from 'vitest'
import { EUROPE } from '../../shared/world/europe.ts'
import { createWorld } from '../../shared/world/rules.ts'
import type { Owner, World } from '../../shared/world/rules.ts'
import { botSquires, canName, mySquires, squiresIn, wonSquire } from './squires.ts'

const ME = { kind: 'player', id: 'me' } as const
const FRANCE: Owner = { kind: 'bot', country: 'FRA' }

/** You began in the Netherlands; these are the owners that differ from a new world. */
function world(owners: Record<string, Owner>, squires: readonly string[] = []): World {
  const made = createWorld(EUROPE, {
    players: [{ id: 'me', shape: 'cross', name: '', country: 'NLD' }],
    now: 0,
  })
  if (!made.ok) throw new Error(made.error)
  return { ...made.world, owners: { ...made.world.owners, ...owners }, squires }
}

describe('who is whose squire', () => {
  it('has none in a new world', () => {
    expect(squiresIn(world({})).size).toBe(0)
  })

  it('has yours that you named, led from the country you began in', () => {
    const squires = squiresIn(world({ BEL: ME, DEU: ME }, ['BEL']))
    expect([...squires.values()]).toEqual([{ code: 'BEL', leader: ME, home: 'NLD' }])
    expect([...mySquires(squires, 'me')]).toEqual(['BEL'])
  })

  it('has no line to a leader whose first country is not theirs any more', () => {
    const squires = squiresIn(world({ NLD: FRANCE, BEL: ME }, ['BEL']))
    expect(squires.get('BEL')?.home).toBeNull()
  })

  it('has the countries a bot country took, which lead from that country', () => {
    const taken = world({ POL: FRANCE, CZE: FRANCE })
    const squires = squiresIn(taken)
    expect(squires.get('POL')).toEqual({ code: 'POL', leader: FRANCE, home: 'FRA' })
    expect(botSquires(taken, squires, 'FRA')).toEqual(expect.arrayContaining(['POL', 'CZE']))
    expect(botSquires(taken, squires, 'POL')).toEqual([])
    expect(mySquires(squires, 'me').size).toBe(0)
  })

  it('counts no squires for a bot country that a player holds now', () => {
    const taken = world({ FRA: ME, POL: FRANCE })
    expect(botSquires(taken, squiresIn(taken), 'FRA')).toEqual([])
  })

  it('has no line to a bot country that somebody else holds, and lists none on its card', () => {
    for (const holder of [ME, { kind: 'bot', country: 'DEU' } as const]) {
      const taken = world({ FRA: holder, POL: FRANCE })
      const squires = squiresIn(taken)
      expect(squires.get('POL')).toEqual({ code: 'POL', leader: FRANCE, home: null })
      expect(botSquires(taken, squires, 'FRA')).toEqual([])
    }
  })

  it('knows what there is to ask after a duel', () => {
    const own = world({ BEL: ME, DEU: ME, FRA: { kind: 'player', id: 'sanne' } }, ['DEU'])
    expect(wonSquire(own, 'me', 'BEL')).toBe('ask')
    expect(wonSquire(own, 'me', 'DEU')).toBe('named')
    expect(wonSquire(own, 'me', 'NLD')).toBeNull()
    expect(wonSquire(own, 'me', 'FRA')).toBeNull()
  })

  it('can name what the rules let you name', () => {
    const own = world({ BEL: ME, DEU: ME }, ['DEU'])
    expect(canName(own, 'me', 'BEL')).toBe(true)
    expect(canName(own, 'me', 'NLD')).toBe(false)
    expect(canName(own, 'me', 'DEU')).toBe(false)
    expect(canName(own, 'me', 'FRA')).toBe(false)
  })
})
