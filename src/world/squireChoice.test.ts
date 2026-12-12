import { describe, expect, it } from 'vitest'
import { EUROPE } from '../../shared/world/europe.ts'
import type { World } from '../../shared/world/rules.ts'
import { defaultHelper, nameable, squiresByStrength } from './squireChoice.ts'
import { worldWith } from './testApi.ts'

/** You began in the Netherlands; Belgium, Germany, Luxembourg and Austria are yours too. */
const world = (squires: readonly string[]): World => ({
  ...worldWith(['NLD', 'BEL', 'DEU', 'LUX', 'AUT']),
  squires,
})

describe('choosing a squire', () => {
  it('puts the strongest first: by level, then by code', () => {
    // Germany is hard, Austria medium, Belgium and Luxembourg easy.
    expect(squiresByStrength(world(['LUX', 'BEL', 'AUT', 'DEU']), EUROPE, '1')).toEqual([
      'DEU',
      'AUT',
      'BEL',
      'LUX',
    ])
    expect(squiresByStrength(world([]), EUROPE, '1')).toEqual([])
  })

  it('takes your strongest against a bot country, and nobody against a player', () => {
    const going = world(['BEL', 'DEU'])
    expect(defaultHelper(going, EUROPE, '1', 'FRA')).toBe('DEU')
    expect(defaultHelper(world([]), EUROPE, '1', 'FRA')).toBeNull()
    const theirs: World = {
      ...going,
      owners: { ...going.owners, FRA: { kind: 'player', id: '2' } },
    }
    expect(defaultHelper(theirs, EUROPE, '1', 'FRA')).toBeNull()
  })

  it('can still name your countries but the one you began in and your squires', () => {
    expect(nameable(world(['BEL']), '1', ['NLD', 'BEL', 'DEU'])).toEqual(['DEU'])
  })
})
