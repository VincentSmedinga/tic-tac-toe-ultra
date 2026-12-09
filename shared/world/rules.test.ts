import { describe, expect, it } from 'vitest'
import {
  checkAttack,
  createWorld,
  defenderOf,
  finishBattle,
  isIn,
  startBattle,
  START_LIVES,
  worldDays,
} from './rules.ts'
import type { AttackError, BattleResult, NewPlayer, World, WorldMap } from './rules.ts'

/**
 * A small hand-made map: a row of countries over land, AAA – BBB – CCC – EEE – FFF, and the island DDD,
 * which borders AAA over sea only.
 */
const map: WorldMap = [
  { code: 'AAA', level: 'easy', character: 'balanced', land: ['BBB'], sea: ['DDD'] },
  { code: 'BBB', level: 'medium', character: 'defender', land: ['AAA', 'CCC'], sea: [] },
  { code: 'CCC', level: 'hard', character: 'wild', land: ['BBB', 'EEE'], sea: [] },
  { code: 'DDD', level: 'easy', character: 'attacker', land: [], sea: ['AAA'] },
  { code: 'EEE', level: 'medium', character: 'balanced', land: ['CCC', 'FFF'], sea: [] },
  { code: 'FFF', level: 'hard', character: 'attacker', land: ['EEE'], sea: [] },
]

const START = Date.UTC(2026, 11, 8, 12)
const ann: NewPlayer = { id: 'ann', shape: 'cross', name: 'Ann', country: 'AAA' }
const bob: NewPlayer = { id: 'bob', shape: 'circle', name: 'Bob', country: 'EEE' }
const everybody = new Set(['ann', 'bob'])

function world(players: readonly NewPlayer[] = [ann]): World {
  const made = createWorld(map, { players, now: START })
  if (!made.ok) throw new Error(`the world was refused: ${made.error}`)
  return made.world
}

function refusal(
  current: World,
  attacker: string,
  country: string,
  present: ReadonlySet<string> = everybody,
): AttackError {
  const checked = checkAttack(current, map, attacker, country, present)
  if (checked.ok) throw new Error('the attack was allowed')
  return checked.error
}

/** Starts and finishes one battle, and expects both to be allowed. */
function battle(
  current: World,
  attacker: string,
  country: string,
  result: BattleResult,
  now = START + 1000,
): World {
  const started = startBattle(current, map, attacker, country, everybody, now)
  if (!started.ok) throw new Error(`the attack on ${country} was refused: ${started.error}`)
  const finished = finishBattle(started.world, {
    country,
    attacker,
    result,
    gameId: `game-${String(started.world.battles.length)}`,
    now: now + 1000,
  })
  if (!finished.ok) throw new Error(`the battle for ${country} could not end: ${finished.error}`)
  return finished.world
}

function lives(current: World, id: string): number | undefined {
  return current.players.find((player) => player.id === id)?.lives
}

describe('a new world', () => {
  it('gives every country its own bot, except where the players begin, and three lives each', () => {
    const made = world([ann, bob])
    expect(made.owners).toEqual({
      AAA: { kind: 'player', id: 'ann' },
      BBB: { kind: 'bot', country: 'BBB' },
      CCC: { kind: 'bot', country: 'CCC' },
      DDD: { kind: 'bot', country: 'DDD' },
      EEE: { kind: 'player', id: 'bob' },
      FFF: { kind: 'bot', country: 'FFF' },
    })
    expect(made.players.map((player) => player.lives)).toEqual([START_LIVES, START_LIVES])
    expect(START_LIVES).toBe(3)
    expect(made.field).toEqual({ width: 7, height: 7, winLength: 5 })
    expect(made).toMatchObject({ startedAt: START, endedAt: null, winner: null, battles: [] })
  })

  it('is refused on a field of 36 cells or fewer, or one the engine does not play', () => {
    const on = (field: { width: number; height: number; winLength: number }) => {
      const made = createWorld(map, { field, players: [ann], now: START })
      return made.ok ? 'ok' : made.error
    }
    expect(on({ width: 5, height: 5, winLength: 4 })).toBe('field')
    expect(on({ width: 7, height: 5, winLength: 5 })).toBe('field')
    expect(on({ width: 9, height: 5, winLength: 5 })).toBe('ok')
    expect(on({ width: 7, height: 7, winLength: 5 })).toBe('ok')
    expect(on({ width: 8, height: 8, winLength: 5 })).toBe('field')
  })

  it('takes one to eight players, each with an id and a shape of their own', () => {
    const players = (count: number): NewPlayer[] =>
      (
        [
          'cross',
          'circle',
          'square',
          'diamond',
          'star',
          'plus',
          'asterisk',
          'oval',
          'heart',
        ] as const
      )
        .slice(0, count)
        .map((shape, index) => ({ id: shape, shape, name: '', country: `C${String(index)}` }))
    const big: WorldMap = Array.from({ length: 9 }, (_, index) => ({
      code: `C${String(index)}`,
      level: 'easy',
      character: 'balanced',
      land: [],
      sea: [],
    }))
    const error = (list: readonly NewPlayer[]) => {
      const made = createWorld(big, { players: list, now: START })
      return made.ok ? 'ok' : made.error
    }
    expect(error([])).toBe('players')
    expect(error(players(1))).toBe('ok')
    expect(error(players(8))).toBe('ok')
    expect(error(players(9))).toBe('players')
    expect(error([...players(1), { ...ann, shape: 'heart', country: 'C5' }])).toBe('ok')
    expect(error([...players(1), { ...ann, id: 'cross', country: 'C5' }])).toBe('players')
    expect(
      error([
        { ...ann, country: 'C1' },
        { ...bob, shape: 'cross', country: 'C2' },
      ]),
    ).toBe('players')
  })

  it('never lets two players begin in the same country, or in one that is not on the map', () => {
    const error = (players: readonly NewPlayer[]) => {
      const made = createWorld(map, { players, now: START })
      return made.ok ? 'ok' : made.error
    }
    expect(error([ann, { ...bob, country: 'AAA' }])).toBe('country')
    expect(error([{ ...ann, country: 'ZZZ' }])).toBe('country')
  })

  it('has an empty name for the player of a world played alone', () => {
    expect(world([{ ...ann, name: '' }]).players[0]?.name).toBe('')
  })
})

describe('attacking', () => {
  it('is allowed on a country that borders one of yours over land', () => {
    expect(checkAttack(world(), map, 'ann', 'BBB', everybody)).toEqual({
      ok: true,
      defender: { kind: 'bot', country: 'BBB', level: 'medium', character: 'defender' },
    })
  })

  it('is allowed on a country that borders one of yours over sea only', () => {
    expect(checkAttack(world(), map, 'ann', 'DDD', everybody)).toMatchObject({ ok: true })
  })

  it('is refused with a code for each reason', () => {
    const both = world([ann, bob])
    expect(refusal(both, 'ann', 'AAA')).toBe('own')
    expect(refusal(both, 'ann', 'CCC')).toBe('not-neighbour')
    expect(refusal(both, 'ann', 'ZZZ')).toBe('not-neighbour')
    expect(refusal(both, 'eve', 'BBB')).toBe('out')

    const outAnn = [1, 2, 3].reduce((current) => battle(current, 'ann', 'BBB', 'defender'), both)
    expect(lives(outAnn, 'ann')).toBe(0)
    expect(refusal(outAnn, 'ann', 'BBB')).toBe('out')

    const alone = [1, 2, 3].reduce((current) => battle(current, 'ann', 'BBB', 'defender'), world())
    expect(alone.endedAt).not.toBeNull()
    expect(refusal(alone, 'ann', 'BBB')).toBe('world-over')
  })

  it('is refused while a battle is going on for that country', () => {
    const both = battle(world([ann, bob]), 'bob', 'CCC', 'attacker')
    const started = startBattle(both, map, 'ann', 'BBB', everybody, START)
    if (!started.ok) throw new Error(started.error)
    expect(refusal(started.world, 'bob', 'BBB')).toBe('busy')
  })

  it('is refused while the player who owns it is in a battle, or the attacker defends one', () => {
    // Bob holds CCC and EEE; Ann takes BBB and borders Bob.
    const near = battle(
      battle(world([ann, bob]), 'bob', 'CCC', 'attacker'),
      'ann',
      'BBB',
      'attacker',
    )
    const bobAttacks = startBattle(near, map, 'bob', 'DDD', everybody, START)
    expect(bobAttacks).toMatchObject({ ok: false, error: 'not-neighbour' })

    const annAttacks = startBattle(near, map, 'ann', 'DDD', everybody, START)
    if (!annAttacks.ok) throw new Error(annAttacks.error)
    expect(refusal(annAttacks.world, 'bob', 'BBB')).toBe('busy')

    const bobDefends = startBattle(near, map, 'ann', 'CCC', everybody, START)
    if (!bobDefends.ok) throw new Error(bobDefends.error)
    expect(bobDefends.defender).toEqual({ kind: 'player', id: 'bob' })
    expect(checkAttack(near, map, 'bob', 'FFF', everybody)).toMatchObject({ ok: true })
    expect(refusal(bobDefends.world, 'bob', 'FFF')).toBe('busy')
  })

  it('is refused on a country of a player who is away, which only the server knows', () => {
    const near = battle(
      battle(world([ann, bob]), 'bob', 'CCC', 'attacker'),
      'ann',
      'BBB',
      'attacker',
    )
    expect(refusal(near, 'ann', 'CCC', new Set(['ann']))).toBe('locked')
    expect(checkAttack(near, map, 'ann', 'CCC', everybody)).toMatchObject({ ok: true })
  })

  it('takes the place of a battle the attacker began and never finished, which changes nothing', () => {
    const first = startBattle(world(), map, 'ann', 'BBB', everybody, START)
    if (!first.ok) throw new Error(first.error)
    expect(first.world.fights).toEqual([
      { country: 'BBB', attacker: 'ann', defender: { kind: 'bot', country: 'BBB' }, since: START },
    ])
    const again = startBattle(first.world, map, 'ann', 'BBB', everybody, START + 5)
    if (!again.ok) throw new Error(again.error)
    expect(again.world.fights).toHaveLength(1)
    const other = startBattle(again.world, map, 'ann', 'DDD', everybody, START + 9)
    if (!other.ok) throw new Error(other.error)
    expect(other.world.fights.map((fight) => fight.country)).toEqual(['DDD'])
    expect(lives(other.world, 'ann')).toBe(3)
    expect(
      finishBattle(other.world, {
        country: 'BBB',
        attacker: 'ann',
        result: 'attacker',
        gameId: 'x',
        now: START,
      }),
    ).toEqual({ ok: false, error: 'no-battle' })
  })
})

describe("a battle's result", () => {
  it('gives the country to the attacker who wins, and keeps the battle', () => {
    const after = battle(world(), 'ann', 'BBB', 'attacker')
    expect(after.owners.BBB).toEqual({ kind: 'player', id: 'ann' })
    expect(lives(after, 'ann')).toBe(3)
    expect(after.fights).toEqual([])
    expect(after.battles).toEqual([
      {
        country: 'BBB',
        attacker: 'ann',
        defender: { kind: 'bot', country: 'BBB' },
        result: 'attacker',
        gameId: 'game-0',
        at: START + 2000,
      },
    ])
  })

  it('costs the attacker who loses a life and no country', () => {
    const won = battle(world(), 'ann', 'BBB', 'attacker')
    const lost = battle(won, 'ann', 'CCC', 'defender')
    expect(lives(lost, 'ann')).toBe(2)
    expect(lost.owners).toEqual(won.owners)
  })

  it('changes nothing in a draw', () => {
    const before = world()
    const after = battle(before, 'ann', 'BBB', 'draw')
    expect(after.owners).toEqual(before.owners)
    expect(after.players).toEqual(before.players)
    expect(after.battles.map((each) => each.result)).toEqual(['draw'])
  })

  it('never costs a defender a life', () => {
    const near = battle(
      battle(world([ann, bob]), 'bob', 'CCC', 'attacker'),
      'ann',
      'BBB',
      'attacker',
    )
    const bobLoses = battle(near, 'ann', 'CCC', 'attacker')
    expect(lives(bobLoses, 'bob')).toBe(3)
    expect(bobLoses.owners.CCC).toEqual({ kind: 'player', id: 'ann' })
    const annLoses = battle(near, 'ann', 'CCC', 'defender')
    expect(lives(annLoses, 'ann')).toBe(2)
    expect(lives(annLoses, 'bob')).toBe(3)
  })
})

describe('the last life', () => {
  it('gives all the countries of the attacker to the bot country that defended, which grows', () => {
    const ownsTwo = battle(
      battle(world([ann, bob]), 'ann', 'DDD', 'attacker'),
      'ann',
      'BBB',
      'attacker',
    )
    const twice = battle(battle(ownsTwo, 'ann', 'CCC', 'defender'), 'ann', 'CCC', 'defender')
    expect(lives(twice, 'ann')).toBe(1)
    const out = battle(twice, 'ann', 'CCC', 'defender')
    expect(lives(out, 'ann')).toBe(0)
    for (const code of ['AAA', 'BBB', 'DDD']) {
      expect(out.owners[code]).toEqual({ kind: 'bot', country: 'CCC' })
    }
    expect(out.endedAt).toBeNull()
  })

  it('gives all the countries of the attacker to the player who defended', () => {
    const near = battle(
      battle(world([ann, bob]), 'bob', 'CCC', 'attacker'),
      'ann',
      'BBB',
      'attacker',
    )
    const twice = battle(battle(near, 'ann', 'CCC', 'defender'), 'ann', 'CCC', 'defender')
    const out = battle(twice, 'ann', 'CCC', 'defender')
    expect(lives(out, 'ann')).toBe(0)
    expect(out.owners.AAA).toEqual({ kind: 'player', id: 'bob' })
    expect(out.owners.BBB).toEqual({ kind: 'player', id: 'bob' })
  })
})

describe('a player who loses their last country while defending', () => {
  it('is out, and keeps their lives', () => {
    const near = battle(
      battle(world([ann, bob]), 'ann', 'BBB', 'attacker'),
      'ann',
      'CCC',
      'attacker',
    )
    const bobPlayer = near.players.find((player) => player.id === 'bob')
    if (bobPlayer === undefined) throw new Error('no Bob')
    expect(isIn(near, bobPlayer)).toBe(true)

    const bobLost = battle(near, 'ann', 'EEE', 'attacker')
    expect(lives(bobLost, 'bob')).toBe(3)
    expect(isIn(bobLost, bobPlayer)).toBe(false)
    expect(refusal(bobLost, 'bob', 'CCC')).toBe('out')
    expect(bobLost.endedAt).toBeNull()
  })
})

describe('who defends', () => {
  it('is a country held by a grown bot country, played with its level and character', () => {
    const ownsTwo = battle(world(), 'ann', 'BBB', 'attacker')
    const grown = [1, 2, 3].reduce((current) => battle(current, 'ann', 'CCC', 'defender'), ownsTwo)
    expect(grown.owners.BBB).toEqual({ kind: 'bot', country: 'CCC' })
    expect(defenderOf(grown, map, 'BBB')).toEqual({
      kind: 'bot',
      country: 'CCC',
      level: 'hard',
      character: 'wild',
    })
    expect(defenderOf(grown, map, 'DDD')).toEqual({
      kind: 'bot',
      country: 'DDD',
      level: 'easy',
      character: 'attacker',
    })
  })
})

describe('the end of a world', () => {
  it('is won when one player owns every country', () => {
    const steps: readonly string[] = ['BBB', 'DDD', 'CCC', 'EEE', 'FFF']
    let current = world()
    for (const country of steps) {
      expect(current.winner).toBeNull()
      current = battle(current, 'ann', country, 'attacker', START + 5000)
    }
    expect(current.winner).toBe('ann')
    expect(current.endedAt).toBe(START + 6000)
    expect(refusal(current, 'ann', 'BBB')).toBe('world-over')
  })

  it('is won by the player who gets every country from the last life of another', () => {
    let current = battle(world([ann, bob]), 'bob', 'FFF', 'attacker')
    for (const country of ['BBB', 'DDD', 'CCC'])
      current = battle(current, 'ann', country, 'attacker')
    for (let life = 0; life < 3; life++) current = battle(current, 'bob', 'CCC', 'defender')
    expect(current.winner).toBe('ann')
    expect(current.endedAt).not.toBeNull()
  })

  it('is over without a winner when every player is out', () => {
    const lost = [1, 2, 3].reduce((current) => battle(current, 'ann', 'BBB', 'defender'), world())
    expect(lost.winner).toBeNull()
    expect(lost.endedAt).toBe(START + 2000)
    expect(lost.fights).toEqual([])
  })

  it('does not come in a shared world while somebody is in', () => {
    const annOut = [1, 2, 3].reduce(
      (current) => battle(current, 'ann', 'BBB', 'defender'),
      world([ann, bob]),
    )
    expect(lives(annOut, 'ann')).toBe(0)
    expect(annOut.endedAt).toBeNull()
    expect(checkAttack(annOut, map, 'bob', 'CCC', everybody)).toMatchObject({ ok: true })
  })

  it('is over when the last player in is out, after another lost every country defending', () => {
    // Ann takes BBB and CCC, then Bob's only country EEE: Bob keeps his lives but is out.
    const steps = ['BBB', 'CCC', 'EEE'].reduce(
      (current, country) => battle(current, 'ann', country, 'attacker'),
      world([ann, bob]),
    )
    expect(steps.endedAt).toBeNull()
    const annOut = [1, 2, 3].reduce((current) => battle(current, 'ann', 'FFF', 'defender'), steps)
    expect(annOut.winner).toBeNull()
    expect(annOut.endedAt).toBe(START + 2000)
  })
})

describe('how long a world lasted', () => {
  it('counts the days on the calendar in the Netherlands', () => {
    // 23:30 on 8 December in the Netherlands, 22:30 in UTC.
    const lateEvening = Date.UTC(2026, 11, 8, 22, 30)
    const begun = { ...world(), startedAt: lateEvening }
    expect(worldDays(begun, Date.UTC(2026, 11, 8, 22, 50))).toBe(0)
    // 00:30 on 9 December in the Netherlands: a day later, though it is still 8 December in UTC.
    expect(worldDays(begun, Date.UTC(2026, 11, 8, 23, 30))).toBe(1)
    expect(worldDays({ ...begun, endedAt: Date.UTC(2026, 11, 27, 9) }, Date.UTC(2027, 0, 5))).toBe(
      19,
    )
  })

  it('counts the days in summer time too', () => {
    // 23:30 on 27 March 2027 in winter time; 24 hours later it is 00:30 on 29 March in summer time.
    const before = { ...world(), startedAt: Date.UTC(2027, 2, 27, 22, 30) }
    expect(worldDays(before, Date.UTC(2027, 2, 28, 22, 30))).toBe(2)
  })
})
