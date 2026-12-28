import { describe, expect, it } from 'vitest'
import {
  checkAttack,
  createWorld,
  defenderOf,
  finishBattle,
  helperBot,
  helpersOf,
  isIn,
  nearbyStart,
  nameSquire,
  playedLevel,
  playedMap,
  squireOf,
  squiresOf,
  startBattle,
  strongestSquire,
  START_LIVES,
  worldDays,
  worldPlayersMax,
} from './rules.ts'
import { SHAPE_IDS } from '../shapes.ts'
import { MAP_IDS, WORLD_MAPS } from './maps.ts'
import type { AttackError, BattleResult, NewPlayer, Owner, World, WorldMap } from './rules.ts'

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

  it('never lets two players begin in countries that border each other', () => {
    const error = (players: readonly NewPlayer[]) => {
      const made = createWorld(map, { players, now: START })
      return made.ok ? 'ok' : made.error
    }
    // over land: AAA – BBB; over sea: AAA – DDD (from either side)
    expect(error([ann, { ...bob, country: 'BBB' }])).toBe('country')
    expect(
      error([
        { ...ann, country: 'BBB' },
        { ...bob, country: 'AAA' },
      ]),
    ).toBe('country')
    expect(error([ann, { ...bob, country: 'DDD' }])).toBe('country')
    expect(
      error([
        { ...ann, country: 'DDD' },
        { ...bob, country: 'AAA' },
      ]),
    ).toBe('country')
    // not touching, and alone
    expect(error([ann, { ...bob, country: 'CCC' }])).toBe('ok')
    expect(error([ann, bob])).toBe('ok')
    expect(error([{ ...ann, country: 'BBB' }])).toBe('ok')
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

/** The same world with some countries held by somebody else, to set a situation up. */
function hold(current: World, owners: Readonly<Record<string, Owner>>): World {
  return { ...current, owners: { ...current.owners, ...owners } }
}

/** Names a country a squire, and expects it to be allowed. */
function named(current: World, player: string, country: string): World {
  const made = nameSquire(current, player, country)
  if (!made.ok) throw new Error(`naming ${country} was refused: ${made.error}`)
  return made.world
}

const ann1: Owner = { kind: 'player', id: 'ann' }
const bobOwner: Owner = { kind: 'player', id: 'bob' }
const bot = (country: string): Owner => ({ kind: 'bot', country })

describe('a squire', () => {
  it('is nobody in a new world, and in one stored before squires', () => {
    const fresh = world([ann, bob])
    expect(Object.keys(fresh.owners).filter((code) => squireOf(fresh, code) !== null)).toEqual([])
    expect(fresh.squires).toBeUndefined()
    expect(squiresOf(fresh, ann1)).toEqual([])
    expect(squiresOf({ ...fresh, squires: [] }, ann1)).toEqual([])
    // A world as an older server stored it has no `squires` at all, and finishing a battle in it
    // doesn't add one.
    const after = battle(fresh, 'ann', 'BBB', 'attacker')
    expect('squires' in after).toBe(false)
  })

  it('is a country a player named, until it changes hands', () => {
    const won = battle(world([ann, bob]), 'ann', 'BBB', 'attacker')
    expect(squireOf(won, 'BBB')).toBeNull()
    const ok = named(won, 'ann', 'BBB')
    expect(squireOf(ok, 'BBB')).toEqual(ann1)
    expect(squiresOf(ok, ann1)).toEqual(['BBB'])
    expect(squiresOf(ok, bobOwner)).toEqual([])
    // Naming costs nothing: the same countries are still yours.
    expect(ok.owners).toEqual(won.owners)
    expect(ok.players).toEqual(won.players)
    // A bot country that holds it has it as its squire, whatever the name.
    expect(squireOf(hold(ok, { BBB: bot('CCC') }), 'BBB')).toEqual(bot('CCC'))
  })

  it('is any number of countries, in the order of the map', () => {
    const three = ['BBB', 'CCC'].reduce(
      (current, country) => named(battle(current, 'ann', country, 'attacker'), 'ann', country),
      world([ann, bob]),
    )
    expect(squiresOf(three, ann1)).toEqual(['BBB', 'CCC'])
  })

  it('is refused a name when it is not yours, the country you began in, one already or out', () => {
    const won = battle(world([ann, bob]), 'ann', 'BBB', 'attacker')
    const refused = (current: World, player: string, country: string) => {
      const made = nameSquire(current, player, country)
      if (made.ok) throw new Error('the name was allowed')
      return made.error
    }
    expect(refused(won, 'ann', 'CCC')).toBe('not-yours')
    expect(refused(won, 'ann', 'EEE')).toBe('not-yours')
    expect(refused(won, 'ann', 'ZZZ')).toBe('not-yours')
    expect(refused(won, 'ann', 'AAA')).toBe('start')
    expect(refused(won, 'eve', 'BBB')).toBe('out')
    expect(refused(named(won, 'ann', 'BBB'), 'ann', 'BBB')).toBe('already')

    // The country you began in stays unnameable after it was lost and won back.
    const lostAndBack = hold(won, { AAA: bot('BBB') })
    expect(refused(hold(lostAndBack, { AAA: ann1 }), 'ann', 'AAA')).toBe('start')

    const alone = [1, 2, 3].reduce((current) => battle(current, 'ann', 'BBB', 'defender'), world())
    expect(alone.endedAt).not.toBeNull()
    expect(refused(alone, 'ann', 'AAA')).toBe('world-over')

    const annOut = [1, 2, 3].reduce(
      (current) => battle(current, 'ann', 'BBB', 'defender'),
      world([ann, bob]),
    )
    expect(annOut.endedAt).toBeNull()
    expect(refused(annOut, 'ann', 'AAA')).toBe('out')
  })

  it('of a bot country is a country it holds that is not its own', () => {
    const taken = hold(world([ann, bob]), { BBB: bot('CCC'), DDD: bot('CCC') })
    expect(squireOf(taken, 'BBB')).toEqual(bot('CCC'))
    expect(squiresOf(taken, bot('CCC'))).toEqual(['BBB', 'DDD'])
    expect(squireOf(taken, 'CCC')).toBeNull()
    expect(squiresOf(taken, bot('FFF'))).toEqual([])
    expect(squiresOf(taken, bot('BBB'))).toEqual([])
    // A name has no say over a bot country's squires.
    expect(squireOf({ ...taken, squires: ['BBB', 'CCC'] }, 'CCC')).toBeNull()
  })

  it('of a bot country is every country a player had when it took their last life', () => {
    // Ann takes BBB, names it, and loses her three lives against CCC.
    const lost = [1, 2, 3].reduce(
      (current) => battle(current, 'ann', 'CCC', 'defender'),
      named(battle(world([ann, bob]), 'ann', 'BBB', 'attacker'), 'ann', 'BBB'),
    )
    expect(lost.owners.AAA).toEqual(bot('CCC'))
    expect(lost.owners.BBB).toEqual(bot('CCC'))
    expect(squiresOf(lost, bot('CCC'))).toEqual(['AAA', 'BBB'])
    expect(squiresOf(lost, ann1)).toEqual([])
    expect(lost.squires).toEqual([])
  })

  it('loses its name when somebody conquers the country', () => {
    // Bob names FFF; Ann takes BBB, CCC, EEE and then FFF from Bob.
    const bobHasFFF = named(battle(world([ann, bob]), 'bob', 'FFF', 'attacker'), 'bob', 'FFF')
    expect(squireOf(bobHasFFF, 'FFF')).toEqual(bobOwner)
    const annNear = ['BBB', 'CCC'].reduce(
      (current, country) => battle(current, 'ann', country, 'attacker'),
      bobHasFFF,
    )
    expect(annNear.squires).toEqual(['FFF'])
    const takesEEE = battle(annNear, 'ann', 'EEE', 'attacker')
    expect(takesEEE.squires).toEqual(['FFF'])
    const takesFFF = battle(takesEEE, 'ann', 'FFF', 'attacker')
    expect(takesFFF.owners.FFF).toEqual(ann1)
    expect(takesFFF.squires).toEqual([])
    expect(squireOf(takesFFF, 'FFF')).toBeNull()
  })

  it('keeps the names of the countries that did not change hands', () => {
    const near = named(battle(world([ann, bob]), 'ann', 'BBB', 'attacker'), 'ann', 'BBB')
    const more = battle(near, 'ann', 'CCC', 'attacker')
    expect(more.squires).toEqual(['BBB'])
    expect(battle(more, 'ann', 'EEE', 'draw').squires).toEqual(['BBB'])
    expect(battle(more, 'ann', 'EEE', 'defender').squires).toEqual(['BBB'])
  })
})

describe('the strongest squire', () => {
  it('is the highest level, and on a tie the lower country code', () => {
    expect(strongestSquire(map, [])).toBeNull()
    expect(strongestSquire(map, ['DDD', 'BBB', 'AAA'])).toBe('BBB')
    expect(strongestSquire(map, ['BBB', 'FFF', 'CCC'])).toBe('CCC')
    expect(strongestSquire(map, ['FFF', 'CCC', 'BBB'])).toBe('CCC')
    expect(strongestSquire(map, ['DDD', 'AAA'])).toBe('AAA')
    expect(strongestSquire(map, ['AAA', 'DDD'])).toBe('AAA')
    expect(strongestSquire(map, ['ZZZ', 'EEE'])).toBe('EEE')
  })
})

describe('who helps in an attack', () => {
  // Ann holds AAA, BBB and CCC; BBB and CCC are her squires. Bob holds EEE.
  function annNamed(): World {
    const base = hold(world([ann, bob]), { BBB: ann1, CCC: ann1 })
    return named(named(base, 'ann', 'BBB'), 'ann', 'CCC')
  }

  it('accepts an attacker helper that is one of their squires, or none', () => {
    const w = annNamed()
    // FFF and DDD are bots': Ann borders DDD over sea from AAA and FFF from none, so use DDD.
    expect(checkAttack(w, map, 'ann', 'DDD', everybody)).toMatchObject({ ok: true })
    expect(checkAttack(w, map, 'ann', 'DDD', everybody, null)).toMatchObject({ ok: true })
    expect(checkAttack(w, map, 'ann', 'DDD', everybody, 'BBB')).toMatchObject({ ok: true })
    expect(checkAttack(w, map, 'ann', 'DDD', everybody, 'CCC')).toMatchObject({ ok: true })
  })

  it('refuses a helper that is not their squire, is the country attacked or began the game', () => {
    const w = annNamed()
    const helperRefusal = (helper: string, country = 'DDD') => {
      const checked = checkAttack(w, map, 'ann', country, everybody, helper)
      return checked.ok ? 'allowed' : checked.error
    }
    expect(helperRefusal('AAA')).toBe('helper')
    expect(helperRefusal('FFF')).toBe('helper')
    expect(helperRefusal('EEE')).toBe('helper')
    expect(helperRefusal('DDD')).toBe('helper')
    expect(helperRefusal('ZZZ')).toBe('helper')
    // A country of hers that is not named is not a squire.
    const plain = hold(world([ann, bob]), { BBB: ann1 })
    expect(checkAttack(plain, map, 'ann', 'DDD', everybody, 'BBB')).toEqual({
      ok: false,
      error: 'helper',
    })
    // Bob is no squire holder either, and the helper of one player is not another's.
    expect(checkAttack(w, map, 'bob', 'FFF', everybody, 'BBB')).toEqual({
      ok: false,
      error: 'helper',
    })
  })

  it('refuses any helper in an attack on the country of a player, and still allows the attack', () => {
    const w = annNamed()
    expect(checkAttack(w, map, 'ann', 'EEE', everybody)).toMatchObject({ ok: true })
    expect(checkAttack(w, map, 'ann', 'EEE', everybody, 'BBB')).toEqual({
      ok: false,
      error: 'helper',
    })
    expect(startBattle(w, map, 'ann', 'EEE', everybody, START, 'BBB')).toEqual({
      ok: false,
      error: 'helper',
    })
  })

  it('keeps the other reasons first', () => {
    const w = annNamed()
    expect(checkAttack(w, map, 'ann', 'AAA', everybody, 'BBB')).toEqual({ ok: false, error: 'own' })
    expect(checkAttack(w, map, 'eve', 'DDD', everybody, 'BBB')).toEqual({ ok: false, error: 'out' })
  })

  it('is the strongest squire of the bot country that holds the attacked country', () => {
    // Ann at AAA attacks BBB, which CCC holds together with DDD and FFF (a hard squire).
    const w = hold(world([ann, bob]), {
      BBB: bot('BBB'),
      DDD: bot('BBB'),
      CCC: bot('BBB'),
      FFF: bot('BBB'),
    })
    expect(squiresOf(w, bot('BBB'))).toEqual(['CCC', 'DDD', 'FFF'])
    expect(helpersOf(w, map, 'BBB')).toEqual({ attacker: null, defender: 'CCC' })
    expect(helpersOf(w, map, 'BBB', 'AAA')).toEqual({ attacker: 'AAA', defender: 'CCC' })
  })

  it('is the attacked squire itself when the country is a squire of its holder', () => {
    const w = hold(world([ann, bob]), { BBB: bot('CCC'), DDD: bot('CCC'), CCC: bot('CCC') })
    expect(helpersOf(w, map, 'BBB').defender).toBe('BBB')
    expect(helpersOf(w, map, 'DDD').defender).toBe('DDD')
    // The holder itself is helped by its strongest squire: BBB.
    expect(helpersOf(w, map, 'CCC').defender).toBe('BBB')
  })

  it('is nobody when the holder has none, and nobody against a player', () => {
    const w = world([ann, bob])
    expect(helpersOf(w, map, 'BBB')).toEqual({ attacker: null, defender: null })
    expect(helpersOf(w, map, 'EEE')).toEqual({ attacker: null, defender: null })
    const bobsOwn = hold(w, { FFF: bobOwner })
    expect(helpersOf(named(bobsOwn, 'bob', 'FFF'), map, 'EEE').defender).toBeNull()
    expect(helpersOf(named(bobsOwn, 'bob', 'FFF'), map, 'FFF').defender).toBeNull()
  })

  it('is recorded in the battle, which keeps meaning the same if the world changes', () => {
    const w = hold(annNamed(), { EEE: bot('FFF'), DDD: bot('DDD') })
    const started = startBattle(w, map, 'ann', 'DDD', everybody, START, 'CCC')
    if (!started.ok) throw new Error(started.error)
    expect(started.helpers).toEqual({ attacker: 'CCC', defender: null })
    expect(started.world.fights).toEqual([
      {
        country: 'DDD',
        attacker: 'ann',
        defender: bot('DDD'),
        since: START,
        helpers: { attacker: 'CCC', defender: null },
      },
    ])
    const finished = finishBattle(started.world, {
      country: 'DDD',
      attacker: 'ann',
      result: 'attacker',
      gameId: 'g',
      now: START + 1,
    })
    if (!finished.ok) throw new Error(finished.error)
    expect(finished.world.battles).toMatchObject([
      { country: 'DDD', helpers: { attacker: 'CCC', defender: null } },
    ])
  })

  it('leaves no record in a battle without helpers, as before', () => {
    const after = battle(world([ann, bob]), 'ann', 'BBB', 'attacker')
    expect(after.battles[0]).not.toHaveProperty('helpers')
    const started = startBattle(world(), map, 'ann', 'BBB', everybody, START)
    if (!started.ok) throw new Error(started.error)
    expect(started.helpers).toEqual({ attacker: null, defender: null })
    expect(started.world.fights[0]).not.toHaveProperty('helpers')
  })
})

describe('how a squire plays', () => {
  it("has its own country's level and the leader's character when a bot country leads", () => {
    expect(helperBot(map, 'BBB', 'CCC')).toEqual({ level: 'medium', character: 'wild' })
    expect(helperBot(map, 'FFF', 'AAA')).toEqual({ level: 'hard', character: 'balanced' })
  })

  it("has its own country's level and character when a person leads", () => {
    expect(helperBot(map, 'BBB', null)).toEqual({ level: 'medium', character: 'defender' })
    expect(helperBot(map, 'DDD', null)).toEqual({ level: 'easy', character: 'attacker' })
  })

  it('is nobody for a country that is not on the map', () => {
    expect(helperBot(map, 'ZZZ', null)).toBeNull()
    expect(helperBot(map, 'BBB', 'ZZZ')).toBeNull()
  })
})

describe('a battle with helpers', () => {
  const results: readonly BattleResult[] = ['attacker', 'defender', 'draw']

  function sameBattle(result: BattleResult, lastLife = false) {
    const base = hold(world([ann, bob]), { BBB: ann1 })
    const squires = named(base, 'ann', 'BBB')
    const prepared = (current: World) =>
      lastLife
        ? {
            ...current,
            players: current.players.map((p) => (p.id === 'ann' ? { ...p, lives: 1 } : p)),
          }
        : current
    const run = (current: World, helper: string | null) => {
      const started = startBattle(prepared(current), map, 'ann', 'DDD', everybody, START, helper)
      if (!started.ok) throw new Error(started.error)
      const finished = finishBattle(started.world, {
        country: 'DDD',
        attacker: 'ann',
        result,
        gameId: 'g',
        now: START + 1,
      })
      if (!finished.ok) throw new Error(finished.error)
      return finished.world
    }
    return { plain: run(base, null), helped: run(squires, 'BBB') }
  }

  it.each(results)('ends with the same owners and lives as without one: %s', (result) => {
    const { plain, helped } = sameBattle(result)
    expect(helped.owners).toEqual(plain.owners)
    expect(helped.players).toEqual(plain.players)
    expect(helped.endedAt).toEqual(plain.endedAt)
    expect(helped.battles.map(({ result: each }) => each)).toEqual([result])
  })

  it('costs only the attacker a life when it is lost, and a draw nothing', () => {
    expect(lives(sameBattle('defender').helped, 'ann')).toBe(2)
    expect(lives(sameBattle('draw').helped, 'ann')).toBe(3)
    expect(lives(sameBattle('attacker').helped, 'ann')).toBe(3)
    expect(lives(sameBattle('defender').helped, 'bob')).toBe(3)
  })

  it("gives every country of the attacker's last life to the defender, squires too", () => {
    const { plain, helped } = sameBattle('defender', true)
    expect(helped.owners).toEqual(plain.owners)
    expect(helped.owners.BBB).toEqual(bot('DDD'))
    expect(helped.owners.AAA).toEqual(bot('DDD'))
    expect(squiresOf(helped, bot('DDD'))).toEqual(['AAA', 'BBB'])
    expect(helped.squires).toEqual([])
  })
})

describe('where a player may begin', () => {
  it('names the country of another player that borders it, over land or over sea', () => {
    expect(nearbyStart(map, 'BBB', ['AAA'])).toBe('AAA')
    expect(nearbyStart(map, 'DDD', ['AAA'])).toBe('AAA')
    expect(nearbyStart(map, 'AAA', ['DDD', 'FFF'])).toBe('DDD')
  })

  it('has none for a country that no other one borders, for no others and for a country held', () => {
    expect(nearbyStart(map, 'CCC', ['AAA'])).toBeNull()
    expect(nearbyStart(map, 'AAA', [])).toBeNull()
    expect(nearbyStart(map, 'AAA', ['AAA'])).toBeNull()
  })
})

describe('how many players a world takes (#281)', () => {
  it('is sixteen on Eurasia, eight on Europe and Asia and on a map that is not named', () => {
    expect(worldPlayersMax('eurasia')).toBe(16)
    expect(worldPlayersMax('europe')).toBe(8)
    expect(worldPlayersMax('asia')).toBe(8)
    expect(worldPlayersMax(undefined)).toBe(8)
  })

  /** A tiny deterministic random number generator, so a failure can be replayed. */
  function random(seed: number) {
    let state = seed
    return () => {
      state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296
      return state / 4_294_967_296
    }
  }

  it('lets sixteen begin on Eurasia, and refuses a seventeenth, and a ninth on Europe', () => {
    const codes = WORLD_MAPS.eurasia.map(({ code }) => code)
    const starts: string[] = []
    for (const code of codes) {
      if (starts.length < 17 && nearbyStart(WORLD_MAPS.eurasia, code, starts) === null) {
        starts.push(code)
      }
    }
    const shapes = SHAPE_IDS
    const players = (count: number): NewPlayer[] =>
      starts.slice(0, count).map((country, index) => ({
        id: String(index + 1),
        shape: shapes[index] ?? 'cross',
        name: `P${String(index + 1)}`,
        country,
      }))
    const make = (count: number, mapId?: 'europe' | 'asia' | 'eurasia') => {
      const made = createWorld(WORLD_MAPS[mapId ?? 'europe'], {
        ...(mapId === undefined ? {} : { mapId }),
        players: players(count),
        now: START,
      })
      return made.ok ? 'ok' : made.error
    }
    expect(starts).toHaveLength(17)
    expect(make(16, 'eurasia')).toBe('ok')
    expect(make(17, 'eurasia')).toBe('players')
    // Europe has no countries for these starts, but too many players is refused first.
    expect(make(9, 'europe')).toBe('players')
    expect(make(9)).toBe('players')
    expect(make(9, 'asia')).toBe('players')
  })

  it('leaves a free country for the sixteenth, however the first fifteen were chosen on Eurasia', () => {
    const map = WORLD_MAPS.eurasia
    const next = random(281)
    // Whoever chooses, in any order and anywhere: the countries that touch no other start. A start
    // takes its own country and its neighbours off the list, so each choice looks at 93 countries once.
    for (let attempt = 0; attempt < 2000; attempt++) {
      let free = map.map(({ code }) => code)
      for (let player = 0; player < 16; player++) {
        expect(
          free.length,
          `attempt ${String(attempt)}, player ${String(player + 1)}`,
        ).toBeGreaterThan(0)
        const pick = free[Math.floor(next() * free.length)] ?? ''
        free = free.filter((code) => code !== pick && nearbyStart(map, code, [pick]) === null)
      }
    }
  })
})

describe('an easier world', () => {
  const easier = (): World => {
    const made = createWorld(map, { players: [ann], now: START, easier: true })
    if (!made.ok) throw new Error(`the world was refused: ${made.error}`)
    return made.world
  }

  it('is marked only when it was made easier', () => {
    expect(easier().easier).toBe(true)
    expect('easier' in world()).toBe(false)
  })

  it('plays every hard country as medium and leaves the others as they are', () => {
    const levels = (current: World) => playedMap(current, map).map(({ level }) => level)
    expect(levels(world())).toEqual(['easy', 'medium', 'hard', 'easy', 'medium', 'hard'])
    expect(levels(easier())).toEqual(['easy', 'medium', 'medium', 'easy', 'medium', 'medium'])
    expect(playedMap(world(), map)).toBe(map)
  })

  it('has its defenders play as medium, a world without it as before', () => {
    expect(defenderOf(easier(), map, 'CCC')).toMatchObject({ level: 'medium', character: 'wild' })
    expect(defenderOf(world(), map, 'CCC')).toMatchObject({ level: 'hard' })
    // The choice stays on the world through its battles.
    const grown = battle(easier(), 'ann', 'BBB', 'attacker')
    expect(grown.easier).toBe(true)
  })

  it('has no country that plays hard on any of the three maps', () => {
    for (const id of MAP_IDS) {
      const real = WORLD_MAPS[id]
      const played = playedMap({ easier: true }, real)
      expect(played.map(({ code }) => code)).toEqual(real.map(({ code }) => code))
      real.forEach((country, index) => {
        const level = played[index]?.level
        expect(level).toBe(country.level === 'hard' ? 'medium' : country.level)
        expect(playedLevel({ easier: true }, country)).toBe(level)
        expect(playedLevel({}, country)).toBe(country.level)
      })
      expect(played.some(({ level }) => level === 'hard')).toBe(false)
    }
  })
})
