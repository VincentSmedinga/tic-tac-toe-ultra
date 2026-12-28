import { describe, expect, it } from 'vitest'
import type { BotLevel } from '../game/index.ts'
import { adviseAttack } from './advice.ts'
import { MAP_IDS, WORLD_MAPS } from './maps.ts'
import { checkAttack, createWorld, nameSquire, startBattle } from './rules.ts'
import type { NewPlayer, CountryCode, Owner, World, WorldCountry, WorldMap } from './rules.ts'

const START = Date.UTC(2026, 11, 27, 12)
const everybody = new Set(['ann', 'bob'])

function country(code: string, level: BotLevel, land: string[], sea: string[] = []): WorldCountry {
  return { code, level, character: 'balanced', land, sea }
}

/**
 * Ann begins in AAA, which borders BBB, CCC and DDD over land and the island SSS over sea.
 * BBB opens EEE and FFF, CCC opens GGG, and Bob's country ZZZ sits behind DDD.
 */
function build(levels: Partial<Record<string, BotLevel>> = {}): WorldMap {
  const l = (code: string, fallback: BotLevel) => levels[code] ?? fallback
  return [
    country('AAA', l('AAA', 'medium'), ['BBB', 'CCC', 'DDD'], ['SSS']),
    country('BBB', l('BBB', 'easy'), ['AAA', 'EEE', 'FFF']),
    country('CCC', l('CCC', 'easy'), ['AAA', 'GGG']),
    country('DDD', l('DDD', 'medium'), ['AAA', 'ZZZ']),
    country('EEE', l('EEE', 'easy'), ['BBB']),
    country('FFF', l('FFF', 'hard'), ['BBB']),
    country('GGG', l('GGG', 'easy'), ['CCC']),
    country('SSS', l('SSS', 'easy'), [], ['AAA']),
    country('ZZZ', l('ZZZ', 'easy'), ['DDD']),
  ]
}

function make(
  map: WorldMap,
  players: readonly NewPlayer[] = [{ id: 'ann', shape: 'cross', name: 'Ann', country: 'AAA' }],
) {
  const made = createWorld(map, { players, now: START })
  if (!made.ok) throw new Error(`refused: ${made.error}`)
  return made.world
}

function owned(world: World, owners: Record<CountryCode, Owner>): World {
  return { ...world, owners: { ...world.owners, ...owners } }
}

const ann: Owner = { kind: 'player', id: 'ann' }
const bob: Owner = { kind: 'player', id: 'bob' }

function advise(world: World, map: WorldMap, id = 'ann', present = everybody) {
  return adviseAttack(world, map, id, present)
}

describe('adviseAttack', () => {
  it('advises the easy country that opens the most, and says it is easy', () => {
    const map = build()
    expect(advise(make(map), map)).toEqual({ level: 'easy', country: 'BBB', opens: 2, count: 2 })
  })

  it('counts an easy neighbour 2, a medium one 1 and a hard one 0', () => {
    // BBB opens EEE (medium, 1) and FFF (hard, 0); CCC opens GGG (easy, 2).
    const map = build({ EEE: 'medium' })
    expect(advise(make(map), map)).toEqual({ level: 'easy', country: 'CCC', opens: 2, count: 1 })
    const flat = build({ EEE: 'hard', GGG: 'hard' })
    expect(advise(make(flat), flat)).toEqual({
      level: 'easy',
      country: 'BBB',
      opens: 0,
      count: 2,
    })
  })

  it('counts a neighbour the player holds, can attack already or a player holds for nothing', () => {
    const map = build()
    // EEE is Bob's, so BBB opens only FFF (hard, 0): CCC wins with GGG.
    const world = owned(make(map), { EEE: bob })
    expect(advise(world, map)).toEqual({ level: 'easy', country: 'CCC', opens: 2, count: 1 })
    // SSS is attackable already, so it opens nothing for DDD-side countries and isn't counted twice.
    const sea = build({ BBB: 'medium', CCC: 'medium', SSS: 'easy' })
    expect(advise(make(sea), sea)?.country).toBe('SSS')
  })

  it('breaks a tie by the lower country code', () => {
    const map = build({ EEE: 'hard', GGG: 'hard', FFF: 'hard' })
    expect(advise(make(map), map)).toEqual({
      level: 'easy',
      country: 'BBB',
      opens: 0,
      count: 2,
    })
    const swapped = build({ BBB: 'easy', CCC: 'easy', EEE: 'easy', FFF: 'easy', GGG: 'hard' })
    // BBB opens 2 + 2, CCC opens 0.
    expect(advise(make(swapped), swapped)?.country).toBe('BBB')
  })

  it('goes to medium when nothing easy can be attacked, and says so', () => {
    const map = build({ BBB: 'medium', CCC: 'hard', SSS: 'hard' })
    expect(advise(make(map), map)).toEqual({
      level: 'medium',
      country: 'BBB',
      opens: 2,
      count: 2,
    })
  })

  it('advises a country as medium in an easier world, where hard ones play as medium', () => {
    const map = build({ BBB: 'hard', CCC: 'hard', DDD: 'hard', SSS: 'hard' })
    const made = createWorld(map, {
      players: [{ id: 'ann', shape: 'cross', name: 'Ann', country: 'AAA' }],
      now: START,
      easier: true,
    })
    if (!made.ok) throw new Error(`refused: ${made.error}`)
    const advice = advise(made.world, map)
    expect(advice?.level).toBe('medium')
    expect(advice?.country).not.toBeNull()
  })

  it('advises nothing but says hard when every country to attack is hard', () => {
    const map = build({ BBB: 'hard', CCC: 'hard', DDD: 'hard', SSS: 'hard' })
    expect(advise(make(map), map)).toEqual({ level: 'hard', country: null, opens: 0, count: 0 })
  })

  it('raises the level of a country to that of its defender’s squire', () => {
    // GGG (hard) is a squire of CCC's holder, so CCC, an easy country, defends at hard.
    const map = build({ GGG: 'hard', BBB: 'hard', SSS: 'hard', DDD: 'hard' })
    const world = owned(make(map), { GGG: { kind: 'bot', country: 'CCC' } })
    expect(advise(world, map)).toEqual({ level: 'hard', country: null, opens: 0, count: 0 })
    // Without the squire CCC is easy and advised.
    expect(advise(make(map), map)?.country).toBe('CCC')
  })

  it('uses the level of the bot that took a country, not its own', () => {
    const map = build({
      BBB: 'easy',
      CCC: 'hard',
      DDD: 'hard',
      SSS: 'hard',
      FFF: 'hard',
      EEE: 'hard',
    })
    const world = owned(make(map), { BBB: { kind: 'bot', country: 'CCC' } })
    expect(advise(world, map)).toEqual({ level: 'hard', country: null, opens: 0, count: 0 })
  })

  it('never advises a country a player holds, and counts none of theirs as opened', () => {
    const map = build({ BBB: 'easy', CCC: 'hard', DDD: 'hard', SSS: 'hard' })
    const two = make(map, [
      { id: 'ann', shape: 'cross', name: 'Ann', country: 'AAA' },
      { id: 'bob', shape: 'circle', name: 'Bob', country: 'ZZZ' },
    ])
    const world = owned(two, { BBB: bob })
    expect(advise(world, map)).toEqual({ level: 'hard', country: null, opens: 0, count: 0 })
  })

  it('names nothing checkAttack would refuse', () => {
    const map = build()
    const two = make(map, [
      { id: 'ann', shape: 'cross', name: 'Ann', country: 'AAA' },
      { id: 'bob', shape: 'circle', name: 'Bob', country: 'ZZZ' },
    ])
    // The country that would win is BBB (easy, opens the most).
    expect(advise(two, map)?.country).toBe('BBB')
    // busy: Bob is fighting for BBB.
    const fighting = startBattle(owned(two, { EEE: bob }), map, 'bob', 'BBB', everybody, START + 1)
    if (!fighting.ok) throw new Error(fighting.error)
    expect(advise(fighting.world, map)?.country).toBe('CCC')
    // own: BBB is Ann's, so it is not advised and CCC is.
    expect(advise(owned(two, { BBB: ann }), map)?.country).toBe('CCC')
    // locked: a player's country is never a candidate, so `locked` can't arise; this only shows
    // that a country held by an absent player is not advised.
    const away = owned(two, { BBB: bob })
    expect(advise(away, map, 'ann', new Set(['ann']))?.country).toBe('CCC')
  })

  it('skips a country whose holder is away (locked) and one it does not border', () => {
    const map = build({ BBB: 'hard', CCC: 'hard', DDD: 'hard', SSS: 'hard' })
    const two = make(map, [
      { id: 'ann', shape: 'cross', name: 'Ann', country: 'AAA' },
      { id: 'bob', shape: 'circle', name: 'Bob', country: 'ZZZ' },
    ])
    const world = owned(two, { SSS: bob })
    // SSS is easy for a bot but held by Bob, who is away: nothing to advise.
    expect(advise(world, map, 'ann', new Set(['ann']))).toEqual({
      level: 'hard',
      country: null,
      opens: 0,
      count: 0,
    })
  })

  it('advises nothing when the world is over, the player is out or unknown', () => {
    const map = build()
    const world = make(map)
    expect(advise({ ...world, endedAt: START + 5 }, map)).toBeNull()
    expect(advise(world, map, 'nobody')).toBeNull()
    const out = { ...world, players: world.players.map((p) => ({ ...p, lives: 0 })) }
    expect(advise(out, map)).toBeNull()
  })

  it('advises nothing for a player with nothing to attack', () => {
    const map = build()
    const world = owned(make(map), {
      BBB: ann,
      CCC: ann,
      DDD: ann,
      SSS: ann,
      EEE: ann,
      FFF: ann,
      GGG: ann,
      ZZZ: ann,
    })
    expect(advise(world, map)).toBeNull()
  })

  it('ignores the squires a player named of their own', () => {
    const map = build()
    const world = owned(make(map), { BBB: ann })
    const named = nameSquire(world, 'ann', 'BBB')
    if (!named.ok) throw new Error(named.error)
    expect(advise(named.world, map)).toEqual(advise(world, map))
  })

  it('gives the same answer twice', () => {
    const map = build()
    const world = make(map)
    expect(advise(world, map)).toEqual(advise(world, map))
  })

  it('does not advise a country that does not border the player (not-neighbour)', () => {
    const map = build({ BBB: 'hard', CCC: 'hard', DDD: 'hard', SSS: 'hard' })
    // EEE, GGG and ZZZ are easy but out of reach.
    expect(advise(make(map), map)?.country).toBeNull()
  })

  it.each(MAP_IDS)('only advises what can be attacked, from every start, on %s', (id) => {
    const map = WORLD_MAPS[id]
    let advised = 0
    for (const { code } of map) {
      const world = make(map, [{ id: 'ann', shape: 'cross', name: 'Ann', country: code }])
      const advice = advise(world, map)
      if (advice === null || advice.country === null) continue
      advised += 1
      expect(checkAttack(world, map, 'ann', advice.country, everybody).ok).toBe(true)
      expect(world.owners[advice.country]?.kind).toBe('bot')
    }
    expect(advised).toBeGreaterThan(0)
  })
})
