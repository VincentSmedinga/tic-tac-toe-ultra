import { describe, expect, it } from 'vitest'
import { storedPlayerSchema } from './protocol.ts'
import {
  attackRequestSchema,
  attackSchema,
  squireRequestSchema,
  worldViewSchema,
} from './world-protocol.ts'

const VIEW = {
  id: 'worldworldworldw',
  field: { width: 7, height: 7, winLength: 5 },
  players: [],
  owners: {},
  battles: [],
  fights: [],
  startedAt: 0,
  endedAt: null,
  winner: null,
}

describe('what a world says about squires', () => {
  it('has no squires in a world sent before squires, and no helpers in its battles and fights', () => {
    const old = worldViewSchema.parse({
      ...VIEW,
      battles: [
        {
          country: 'BEL',
          attacker: '1',
          defender: { kind: 'bot', country: 'BEL' },
          result: 'draw',
          gameId: null,
          at: 1,
        },
      ],
      fights: [
        { country: 'DEU', attacker: '1', defender: { kind: 'bot', country: 'DEU' }, since: 1 },
      ],
    })
    expect(old.squires).toEqual([])
    expect(old.battles[0]).not.toHaveProperty('helpers')
    expect(old.fights[0]).not.toHaveProperty('helpers')
  })

  it('reads the names and the helpers of a battle and a fight', () => {
    const helpers = { attacker: 'BEL', defender: null }
    const view = worldViewSchema.parse({
      ...VIEW,
      squires: ['BEL'],
      fights: [
        {
          country: 'DEU',
          attacker: '1',
          defender: { kind: 'bot', country: 'DEU' },
          since: 1,
          helpers,
        },
      ],
    })
    expect(view.squires).toEqual(['BEL'])
    expect(view.fights[0]?.helpers).toEqual(helpers)
  })
})

describe('what an attack asks and answers', () => {
  it('takes a helper, null for alone, or none, which is an app from before squires', () => {
    expect(attackRequestSchema.parse({ country: 'BEL' })).toEqual({ country: 'BEL' })
    expect(attackRequestSchema.parse({ country: 'BEL', helper: null }).helper).toBeNull()
    expect(attackRequestSchema.parse({ country: 'BEL', helper: 'NLD' }).helper).toBe('NLD')
    expect(attackRequestSchema.safeParse({ country: 'BEL', helper: 3 }).success).toBe(false)
    expect(attackRequestSchema.safeParse({ country: 'BEL', helper: 'nld' }).success).toBe(false)
  })

  it('names a squire by its country alone', () => {
    expect(squireRequestSchema.safeParse({ country: 'BEL' }).success).toBe(true)
    expect(squireRequestSchema.safeParse({}).success).toBe(false)
  })

  it('answers with helpers per side, or with none at all', () => {
    const attack = {
      id: 'attackattackatt1',
      country: 'BEL',
      defender: { country: 'BEL', level: 'easy', character: 'balanced' },
      shapes: ['cross', 'circle'],
    }
    expect(attackSchema.parse(attack)).not.toHaveProperty('helpers')
    const helpers = {
      attacker: { country: 'NLD', level: 'medium', character: 'wild' },
      defender: null,
    }
    expect(attackSchema.parse({ ...attack, helpers }).helpers).toEqual(helpers)
  })
})

describe('a stored player with a helper', () => {
  it('has its country and its bot, and a player kept before has none', () => {
    const helper = { country: 'NLD', ai: { level: 'medium', character: 'wild' } }
    expect(storedPlayerSchema.parse({ id: 'cross', helper }).helper).toEqual(helper)
    expect(storedPlayerSchema.parse({ id: 'cross' })).not.toHaveProperty('helper')
  })
})
