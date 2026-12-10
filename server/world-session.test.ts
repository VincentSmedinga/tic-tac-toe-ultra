import { describe, expect, it } from 'vitest'
import type { Move } from '../shared/game/index.ts'
import { storedGameSchema } from '../shared/protocol.ts'
import type { ShapeId } from '../shared/shapes.ts'
import { ASIA } from '../shared/world/asia.ts'
import { EUROPE } from '../shared/world/europe.ts'
import { createWorld } from '../shared/world/rules.ts'
import type { WorldMap } from '../shared/world/rules.ts'
import {
  attackSchema,
  battleAnswerSchema,
  worldSummarySchema,
  worldViewSchema,
} from '../shared/world-protocol.ts'
import type { Attack, NewWorld, WorldErrorCode, WorldSummary } from '../shared/world-protocol.ts'
import type { Owner } from './archive-store.ts'
import type { Finished } from './room-logic.ts'
import { botShape, WorldSession } from './world-session.ts'
import type { WorldData } from './world-session.ts'

/** A small map: AAA – BBB – CCC over land, and the island DDD over sea from AAA. */
const MAP: WorldMap = [
  { code: 'AAA', level: 'easy', character: 'balanced', land: ['BBB'], sea: ['DDD'] },
  { code: 'BBB', level: 'medium', character: 'defender', land: ['AAA', 'CCC'], sea: [] },
  { code: 'CCC', level: 'hard', character: 'wild', land: ['BBB'], sea: [] },
  { code: 'DDD', level: 'easy', character: 'attacker', land: [], sea: ['AAA'] },
]

const TOKEN = 'token-of-anna-0001'
const OTHER = 'token-of-somebody-else'
const FIELD = { width: 7, height: 7, winLength: 5 }
const NEW: NewWorld = { field: FIELD, country: 'AAA', shape: 'cross' }
const WORLD_ID = 'world00000000001'

/**
 * A world without Cloudflare: its data in a variable, a clock that moves on, ids that count up. It
 * plays on `map`, or with `null` on the map each world names, as the Durable Object does.
 */
function fakeWorld(map: WorldMap | null = MAP) {
  let data: WorldData | null = null
  let time = 1_700_000_000_000
  let ids = 0
  const archived: { id: string; game: Finished }[] = []
  const summaries: { summary: WorldSummary; owners: Owner[] }[] = []
  const session = new WorldSession(
    {
      load: () => data,
      save: (next) => {
        data = structuredClone(next)
      },
      now: () => (time += 1000),
      hash: (token) => Promise.resolve(`hash-of-${token}`),
      newId: () => `id${String((ids += 1)).padStart(14, '0')}`,
      archive: (id, game) => {
        archived.push({ id, game })
        return Promise.resolve()
      },
      summarise: (summary, owners) => {
        summaries.push({ summary, owners })
      },
      // Nobody has the world open: worlds played together are in world-together.test.ts.
      sockets: () => [],
      attach: () => undefined,
      send: () => undefined,
      close: () => undefined,
      wakeAt: () => undefined,
      makeRoom: () => Promise.resolve(null),
    },
    map ?? undefined,
  )
  return {
    session,
    archived,
    summaries,
    data: () => data,
    setData: (next: WorldData) => {
      data = next
    },
  }
}

async function madeWorld(map: WorldMap = MAP, settings: NewWorld = NEW) {
  const world = fakeWorld(map)
  expect(await world.session.create(WORLD_ID, TOKEN, settings)).toEqual({ ok: true })
  return world
}

async function attacked(world: ReturnType<typeof fakeWorld>, country: string): Promise<Attack> {
  const begun = await world.session.attack(TOKEN, country)
  if (!begun.ok) throw new Error(`the attack on ${country} was refused: ${begun.error}`)
  return attackSchema.parse(begun.answer)
}

async function refusal(promise: Promise<{ ok: boolean; error?: WorldErrorCode | 'taken' }>) {
  const answer = await promise
  expect(answer.ok).toBe(false)
  return answer.error
}

/** The moves of a battle: the cells in order, the attacker first, then the bot, in turn. */
function movesOf(shapes: readonly [ShapeId, ShapeId], cells: readonly [number, number][]): Move[] {
  return cells.map(([x, y], index) => ({ player: shapes[index % 2] ?? shapes[0], x, y }))
}

/** The attacker makes five in a row along the top. */
const ATTACKER_WINS: [number, number][] = [
  [0, 0],
  [0, 6],
  [1, 0],
  [1, 6],
  [2, 0],
  [2, 6],
  [3, 0],
  [3, 6],
  [4, 0],
]

/** The bot makes five in a row along the bottom. */
const BOT_WINS: [number, number][] = [
  [0, 0],
  [0, 6],
  [0, 2],
  [1, 6],
  [0, 4],
  [2, 6],
  [6, 0],
  [3, 6],
  [6, 2],
  [4, 6],
]

/** A game on 7 × 7 with five in a row where nobody can win any more after 40 moves. */
const DRAW: [number, number][] = [
  [3, 6], [6, 4], [1, 5], [0, 3], [0, 4], [6, 3], [5, 5], [1, 4], [1, 1], [4, 4],
  [2, 3], [4, 1], [4, 0], [6, 6], [2, 5], [2, 2], [5, 6], [1, 3], [4, 2], [2, 0],
  [5, 4], [3, 1], [3, 0], [2, 6], [6, 2], [3, 3], [4, 6], [0, 2], [4, 5], [1, 0],
  [0, 5], [3, 5], [5, 1], [5, 2], [4, 3], [0, 0], [6, 0], [6, 5], [3, 4], [1, 2],
] // prettier-ignore

async function handedIn(
  world: ReturnType<typeof fakeWorld>,
  attack: Attack,
  cells: readonly [number, number][],
) {
  const answer = await world.session.handIn(TOKEN, attack.id, movesOf(attack.shapes, cells))
  if (!answer.ok) throw new Error(`the battle was refused: ${answer.error}`)
  return battleAnswerSchema.parse(answer.answer)
}

describe('making a world', () => {
  it('makes a world for one player, who begins in their country with three lives', async () => {
    const world = await madeWorld()
    const seen = await world.session.view(TOKEN)
    if (!seen.ok) throw new Error(seen.error)
    const view = worldViewSchema.parse(seen.world)
    expect(view).toMatchObject({
      id: WORLD_ID,
      field: FIELD,
      players: [{ id: '1', shape: 'cross', name: '', country: 'AAA', lives: 3 }],
      owners: {
        AAA: { kind: 'player', id: '1' },
        BBB: { kind: 'bot', country: 'BBB' },
        CCC: { kind: 'bot', country: 'CCC' },
        DDD: { kind: 'bot', country: 'DDD' },
      },
      battles: [],
      fights: [],
      endedAt: null,
      winner: null,
      you: '1',
    })
  })

  it('shows the world to anyone with its id, without saying who they are, and never a token', async () => {
    const world = await madeWorld()
    const anybody = await world.session.view(null)
    const somebody = await world.session.view(OTHER)
    if (!anybody.ok || !somebody.ok) throw new Error('the world was not shown')
    expect(anybody.world.you).toBeUndefined()
    expect(somebody.world.you).toBeUndefined()
    expect(JSON.stringify(anybody.world)).not.toContain(TOKEN)
    expect(JSON.stringify(anybody.world)).not.toContain('hash-of')
  })

  it('keeps only the hash of the token', async () => {
    const world = await madeWorld()
    expect(world.data()?.tokens).toEqual({ '1': `hash-of-${TOKEN}` })
    expect(JSON.stringify(world.data())).not.toContain(`"${TOKEN}"`)
  })

  it('refuses a field of 36 cells or fewer and a country that is not on the map', async () => {
    const world = fakeWorld()
    const small = { ...NEW, field: { width: 5, height: 7, winLength: 5 } }
    expect(await refusal(world.session.create(WORLD_ID, TOKEN, small))).toBe('bad-world')
    expect(await refusal(world.session.create(WORLD_ID, TOKEN, { ...NEW, country: 'ZZZ' }))).toBe(
      'bad-world',
    )
    expect(world.data()).toBeNull()
  })

  it('says when the id already has a world, so the Worker tries another', async () => {
    const world = await madeWorld()
    expect(await world.session.create(WORLD_ID, OTHER, NEW)).toEqual({ ok: false, error: 'taken' })
    expect(world.data()?.tokens).toEqual({ '1': `hash-of-${TOKEN}` })
  })
})

/** The code, level and character of a country of a map, as its bot plays it. */
function botOf(map: WorldMap, code: string) {
  const country = map.find((each) => each.code === code)
  if (country === undefined) throw new Error(`${code} is not on the map`)
  return { country: code, level: country.level, character: country.character }
}

describe('the map of a world', () => {
  const ASIAN: NewWorld = { map: 'asia', field: FIELD, country: 'TUR', shape: 'cross' }

  async function inAsia(country = 'TUR') {
    const world = fakeWorld(null)
    expect(await world.session.create(WORLD_ID, TOKEN, { ...ASIAN, country })).toEqual({
      ok: true,
    })
    return world
  }

  it('makes a world on Asia with a country of Asia, and keeps, shows and sums up its map', async () => {
    const world = await inAsia('JPN')
    expect(world.data()?.map).toBe('asia')
    expect(Object.keys(world.data()?.world.owners ?? {})).toHaveLength(48)
    const seen = await world.session.view(TOKEN)
    if (!seen.ok) throw new Error(seen.error)
    expect(worldViewSchema.parse(seen.world).map).toBe('asia')
    expect(world.summaries.at(-1)?.summary.map).toBe('asia')
  })

  it('refuses a world on Asia that begins in a country only on the map of Europe', async () => {
    const world = fakeWorld(null)
    expect(await refusal(world.session.create(WORLD_ID, TOKEN, { ...ASIAN, country: 'NLD' }))).toBe(
      'bad-world',
    )
    expect(world.data()).toBeNull()
  })

  it('lets Turkey and Cyprus begin a world on either map', async () => {
    for (const map of ['europe', 'asia'] as const) {
      for (const country of ['TUR', 'CYP']) {
        const world = fakeWorld(null)
        expect(await world.session.create(WORLD_ID, TOKEN, { ...ASIAN, map, country })).toEqual({
          ok: true,
        })
        expect(world.data()?.map).toBe(map)
      }
    }
  })

  it('attacks the neighbours of Asia, over land and over sea, and no country of Europe', async () => {
    const fromTurkey = await inAsia('TUR')
    expect(await attacked(fromTurkey, 'GEO')).toMatchObject({ defender: botOf(ASIA, 'GEO') })
    expect(await refusal(fromTurkey.session.attack(TOKEN, 'GRC'))).toBe('not-neighbour')
    expect(await refusal(fromTurkey.session.attack(TOKEN, 'BGR'))).toBe('not-neighbour')

    const fromCyprus = await inAsia('CYP')
    expect(await attacked(fromCyprus, 'ISR')).toMatchObject({ defender: botOf(ASIA, 'ISR') })
  })

  it('gives a battle won in Asia the country, played by its bot with its level and character in Asia', async () => {
    const world = await inAsia('TUR')
    const attack = await attacked(world, 'IRN')
    const iran = botOf(ASIA, 'IRN')
    expect(iran.level).toBe('hard')
    expect(attack.defender).toEqual(iran)
    const answer = await handedIn(world, attack, ATTACKER_WINS)
    expect(answer.world.map).toBe('asia')
    expect(answer.world.owners.IRN).toEqual({ kind: 'player', id: '1' })
    expect(world.archived[0]?.game.players[1]).toMatchObject({
      ai: { level: iran.level, character: iran.character },
      country: 'IRN',
    })
  })

  it('is won in Asia with all 48 countries', async () => {
    const world = await inAsia('TUR')
    const data = world.data()
    if (data === null) throw new Error('no world')
    const owners = Object.fromEntries(
      ASIA.map(({ code }) => [
        code,
        code === 'GEO'
          ? { kind: 'bot' as const, country: code }
          : { kind: 'player' as const, id: '1' },
      ]),
    )
    world.setData({ ...data, world: { ...data.world, owners } })
    const won = await handedIn(world, await attacked(world, 'GEO'), ATTACKER_WINS)
    expect(Object.values(won.world.owners)).toHaveLength(48)
    expect(won.world.winner).toBe('1')
    expect(won.world.endedAt).not.toBeNull()
  })

  it('is Europe when it is made without a map', async () => {
    const world = fakeWorld(null)
    const withoutMap: NewWorld = { field: FIELD, country: 'NLD', shape: 'cross' }
    expect(await world.session.create(WORLD_ID, TOKEN, withoutMap)).toEqual({ ok: true })
    expect(world.data()?.map).toBe('europe')
    expect(await attacked(world, 'BEL')).toMatchObject({ defender: botOf(EUROPE, 'BEL') })
  })

  it('is Europe when it was stored before worlds named their map', async () => {
    const world = fakeWorld(null)
    const made = createWorld(EUROPE, {
      field: FIELD,
      players: [{ id: '1', shape: 'cross', name: '', country: 'NLD' }],
      now: 1,
    })
    if (!made.ok) throw new Error(made.error)
    // As a world was kept before #179: no map.
    world.setData({
      id: WORLD_ID,
      world: made.world,
      tokens: { '1': `hash-of-${TOKEN}` },
      attacks: [],
    })

    const seen = await world.session.view(TOKEN)
    if (!seen.ok) throw new Error(seen.error)
    expect(seen.world.map).toBe('europe')
    expect(await attacked(world, 'BEL')).toMatchObject({ defender: botOf(EUROPE, 'BEL') })
    expect(await refusal(world.session.attack(TOKEN, 'TUR'))).toBe('not-neighbour')
    const answer = await handedIn(world, await attacked(world, 'DEU'), ATTACKER_WINS)
    expect(answer.world.map).toBe('europe')
    expect(world.summaries.at(-1)?.summary.map).toBe('europe')
    // Nothing is migrated: the world keeps naming no map.
    expect(world.data()).not.toHaveProperty('map')
  })
})

describe('refusals', () => {
  it('answers no-world for a world that was never made', async () => {
    const world = fakeWorld()
    expect(await refusal(world.session.view(TOKEN))).toBe('no-world')
    expect(await refusal(world.session.attack(TOKEN, 'BBB'))).toBe('no-world')
    expect(await refusal(world.session.handIn(TOKEN, 'id00000000000001', []))).toBe('no-world')
  })

  it('answers not-player for a token that is not in the world', async () => {
    const world = await madeWorld()
    const attack = await attacked(world, 'BBB')
    expect(await refusal(world.session.attack(OTHER, 'BBB'))).toBe('not-player')
    expect(
      await refusal(world.session.handIn(OTHER, attack.id, movesOf(attack.shapes, ATTACKER_WINS))),
    ).toBe('not-player')
  })

  it('answers the codes of the rules: own, not-neighbour', async () => {
    const world = await madeWorld()
    expect(await refusal(world.session.attack(TOKEN, 'AAA'))).toBe('own')
    expect(await refusal(world.session.attack(TOKEN, 'CCC'))).toBe('not-neighbour')
    expect(await refusal(world.session.attack(TOKEN, 'ZZZ'))).toBe('not-neighbour')
  })

  it('answers out for a player who has lives but no country', async () => {
    const world = await madeWorld()
    const data = world.data()
    if (data === null) throw new Error('no world')
    world.setData({
      ...data,
      world: {
        ...data.world,
        owners: { ...data.world.owners, AAA: { kind: 'bot', country: 'BBB' } },
      },
    })
    expect(await refusal(world.session.attack(TOKEN, 'BBB'))).toBe('out')
  })

  it('answers busy and locked for the countries of another player', async () => {
    const world = fakeWorld()
    const made = createWorld(MAP, {
      field: FIELD,
      players: [
        { id: '1', shape: 'cross', name: '', country: 'AAA' },
        { id: '2', shape: 'circle', name: '', country: 'BBB' },
      ],
      now: 0,
    })
    if (!made.ok) throw new Error(made.error)
    const tokens = { '1': `hash-of-${TOKEN}`, '2': `hash-of-${OTHER}` }
    world.setData({ id: WORLD_ID, world: made.world, tokens, attacks: [] })
    // The other player isn't there, so their country is locked.
    expect(await refusal(world.session.attack(TOKEN, 'BBB'))).toBe('locked')
    // A battle of the other player's for DDD keeps it busy.
    world.setData({
      id: WORLD_ID,
      world: {
        ...made.world,
        fights: [
          { country: 'DDD', attacker: '2', defender: { kind: 'bot', country: 'DDD' }, since: 0 },
        ],
      },
      tokens,
      attacks: [],
    })
    expect(await refusal(world.session.attack(TOKEN, 'DDD'))).toBe('busy')
  })

  it('answers world-over once the world has ended', async () => {
    const world = await madeWorld([
      { code: 'AAA', level: 'easy', character: 'balanced', land: ['BBB'], sea: [] },
      { code: 'BBB', level: 'easy', character: 'balanced', land: ['AAA'], sea: [] },
    ])
    await handedIn(world, await attacked(world, 'BBB'), ATTACKER_WINS)
    expect(await refusal(world.session.attack(TOKEN, 'BBB'))).toBe('world-over')
  })
})

describe('an attack', () => {
  it('answers its id, the bot country that defends, and the shapes, the attacker first', async () => {
    const world = await madeWorld()
    const attack = await attacked(world, 'BBB')
    expect(attack).toEqual({
      id: 'id00000000000001',
      country: 'BBB',
      defender: { country: 'BBB', level: 'medium', character: 'defender' },
      shapes: ['cross', 'circle'],
    })
    expect(world.data()?.world.fights).toMatchObject([{ country: 'BBB', attacker: '1' }])
  })

  it('reaches a country over sea too', async () => {
    const world = await madeWorld()
    expect((await attacked(world, 'DDD')).defender.country).toBe('DDD')
  })

  it('gives the bot the first shape the attacker does not have', () => {
    expect(botShape('cross')).toBe('circle')
    expect(botShape('circle')).toBe('cross')
    expect(botShape('heart')).toBe('cross')
  })

  it('is replaced by a new attack of the same player, and the old one then changes nothing', async () => {
    const world = await madeWorld()
    const first = await attacked(world, 'DDD')
    const second = await attacked(world, 'BBB')
    expect(world.data()?.world.fights).toMatchObject([{ country: 'BBB' }])
    expect(world.data()?.attacks.map(({ id }) => id)).toEqual([second.id])
    expect(
      await refusal(world.session.handIn(TOKEN, first.id, movesOf(first.shapes, ATTACKER_WINS))),
    ).toBe('no-battle')
    expect(world.data()?.world.owners.DDD).toEqual({ kind: 'bot', country: 'DDD' })
    expect(world.archived).toEqual([])
  })
})

describe('a battle handed in', () => {
  it('refuses a game with an illegal move', async () => {
    const world = await madeWorld()
    const attack = await attacked(world, 'BBB')
    const taken = movesOf(attack.shapes, [
      [0, 0],
      [0, 0],
    ])
    const botFirst = movesOf([attack.shapes[1], attack.shapes[0]], ATTACKER_WINS)
    const outside = movesOf(attack.shapes, [
      [0, 0],
      [7, 0],
    ])
    for (const moves of [taken, botFirst, outside]) {
      expect(await refusal(world.session.handIn(TOKEN, attack.id, moves))).toBe('bad-game')
    }
    expect(world.archived).toEqual([])
  })

  it('refuses a game that is not finished, or that goes on after its end', async () => {
    const world = await madeWorld()
    const attack = await attacked(world, 'BBB')
    const unfinished = movesOf(attack.shapes, ATTACKER_WINS.slice(0, -1))
    const after = movesOf(attack.shapes, [...ATTACKER_WINS, [6, 6]])
    expect(await refusal(world.session.handIn(TOKEN, attack.id, unfinished))).toBe('bad-game')
    expect(await refusal(world.session.handIn(TOKEN, attack.id, after))).toBe('bad-game')
    expect(await refusal(world.session.handIn(TOKEN, attack.id, []))).toBe('bad-game')
    // The battle is still going on, and can be handed in properly.
    await handedIn(world, attack, ATTACKER_WINS)
  })

  it('gives the country to an attacker who wins, and keeps the game under its id', async () => {
    const world = await madeWorld()
    const attack = await attacked(world, 'BBB')
    const answer = await handedIn(world, attack, ATTACKER_WINS)
    expect(answer.world.owners.BBB).toEqual({ kind: 'player', id: '1' })
    expect(answer.world.players[0]?.lives).toBe(3)
    expect(answer.world.battles).toMatchObject([
      { country: 'BBB', attacker: '1', result: 'attacker', gameId: answer.gameId },
    ])
    expect(answer.world.fights).toEqual([])
    expect(answer.world.you).toBe('1')
    expect(world.data()?.attacks).toEqual([])

    const [kept] = world.archived
    expect(kept?.id).toBe(answer.gameId)
    expect(kept?.game).toMatchObject({
      config: { ...FIELD, players: ['cross', 'circle'] },
      players: [
        { id: 'cross' },
        { id: 'circle', ai: { level: 'medium', character: 'defender' }, country: 'BBB' },
      ],
      result: { kind: 'won', winner: 'cross' },
      owners: [{ token: `hash-of-${TOKEN}`, player: 'cross' }],
    })
    expect(kept?.game.moves).toHaveLength(ATTACKER_WINS.length)
    expect(kept?.game.startedAt).toBeTypeOf('number')
    // What the archive keeps of it is a stored game (the owners are kept apart from it).
    const stored = { ...kept?.game, id: answer.gameId, finishedAt: 1 }
    expect(storedGameSchema.safeParse(stored).success).toBe(true)
  })

  it('costs an attacker who loses a life and no country', async () => {
    const world = await madeWorld()
    const answer = await handedIn(world, await attacked(world, 'BBB'), BOT_WINS)
    expect(answer.world.players[0]?.lives).toBe(2)
    expect(answer.world.owners.AAA).toEqual({ kind: 'player', id: '1' })
    expect(answer.world.owners.BBB).toEqual({ kind: 'bot', country: 'BBB' })
    expect(answer.world.battles).toMatchObject([{ result: 'defender' }])
    expect(world.archived[0]?.game.result).toEqual({ kind: 'won', winner: 'circle' })
  })

  it('changes nothing on a draw, but keeps the battle', async () => {
    const world = await madeWorld()
    const answer = await handedIn(world, await attacked(world, 'BBB'), DRAW)
    expect(answer.world.players[0]?.lives).toBe(3)
    expect(answer.world.owners.BBB).toEqual({ kind: 'bot', country: 'BBB' })
    expect(answer.world.battles).toMatchObject([{ result: 'draw' }])
    expect(world.archived[0]?.game.result).toEqual({ kind: 'draw' })
  })

  it('with the last life gives every country to the bot that won, and the world is over', async () => {
    const world = await madeWorld()
    const first = await handedIn(world, await attacked(world, 'DDD'), ATTACKER_WINS)
    expect(first.world.owners.DDD).toEqual({ kind: 'player', id: '1' })
    await handedIn(world, await attacked(world, 'BBB'), BOT_WINS)
    await handedIn(world, await attacked(world, 'BBB'), BOT_WINS)
    const last = await handedIn(world, await attacked(world, 'BBB'), BOT_WINS)
    expect(last.world.players[0]?.lives).toBe(0)
    expect(last.world.owners).toMatchObject({
      AAA: { kind: 'bot', country: 'BBB' },
      DDD: { kind: 'bot', country: 'BBB' },
    })
    expect(last.world.endedAt).not.toBeNull()
    expect(last.world.winner).toBeNull()
    expect(world.archived).toHaveLength(4)
    expect(await refusal(world.session.attack(TOKEN, 'BBB'))).toBe('world-over')
  })

  it('wins the world with the last country', async () => {
    const world = await madeWorld()
    await handedIn(world, await attacked(world, 'BBB'), ATTACKER_WINS)
    await handedIn(world, await attacked(world, 'DDD'), ATTACKER_WINS)
    const won = await handedIn(world, await attacked(world, 'CCC'), ATTACKER_WINS)
    expect(won.world.winner).toBe('1')
    expect(won.world.endedAt).not.toBeNull()
    expect(won.world.battles).toHaveLength(3)
  })

  it('refuses the same battle a second time', async () => {
    const world = await madeWorld()
    const attack = await attacked(world, 'BBB')
    await handedIn(world, attack, ATTACKER_WINS)
    const again = movesOf(attack.shapes, ATTACKER_WINS)
    expect(await refusal(world.session.handIn(TOKEN, attack.id, again))).toBe('no-battle')
    expect(world.archived).toHaveLength(1)
  })
})

describe('the summary for the archive', () => {
  it('is handed over when the world is made, with the hash of the token and never a token', async () => {
    const world = await madeWorld()
    expect(world.summaries).toHaveLength(1)
    const [first] = world.summaries
    expect(first?.owners).toEqual([{ token: `hash-of-${TOKEN}`, player: '1' }])
    expect(first?.summary).toEqual({
      id: WORLD_ID,
      map: 'europe',
      field: FIELD,
      players: [{ id: '1', shape: 'cross', name: '', country: 'AAA', lives: 3, countries: 1 }],
      owners: {
        AAA: { kind: 'player', id: '1' },
        BBB: { kind: 'bot', country: 'BBB' },
        CCC: { kind: 'bot', country: 'CCC' },
        DDD: { kind: 'bot', country: 'DDD' },
      },
      status: 'going',
      startedAt: first?.summary.startedAt,
      endedAt: null,
    })
    expect(worldSummarySchema.safeParse(first?.summary).success).toBe(true)
    expect(JSON.stringify(first?.summary)).not.toContain(TOKEN)
  })

  it('is handed over again when a battle changes it, and not when an attack only begins', async () => {
    const world = await madeWorld()
    const attack = await attacked(world, 'BBB')
    expect(world.summaries).toHaveLength(1)
    await handedIn(world, attack, ATTACKER_WINS)
    expect(world.summaries).toHaveLength(2)
    expect(world.summaries[1]?.summary.players[0]).toMatchObject({ countries: 2, lives: 3 })
    await handedIn(world, await attacked(world, 'CCC'), BOT_WINS)
    expect(world.summaries[2]?.summary.players[0]).toMatchObject({ countries: 2, lives: 2 })
    // A draw changes nothing a card shows.
    await handedIn(world, await attacked(world, 'CCC'), DRAW)
    expect(world.summaries).toHaveLength(3)
  })

  it('says that a world is won, or over, and when it ended', async () => {
    const won = await madeWorld()
    await handedIn(won, await attacked(won, 'BBB'), ATTACKER_WINS)
    await handedIn(won, await attacked(won, 'DDD'), ATTACKER_WINS)
    await handedIn(won, await attacked(won, 'CCC'), ATTACKER_WINS)
    expect(won.summaries.at(-1)?.summary).toMatchObject({
      status: 'won',
      players: [{ countries: 4 }],
      endedAt: won.data()?.world.endedAt,
    })
    expect(won.summaries.at(-1)?.summary.endedAt).not.toBeNull()

    const over = await madeWorld()
    for (let life = 0; life < 3; life++) {
      await handedIn(over, await attacked(over, 'BBB'), BOT_WINS)
    }
    expect(over.summaries.at(-1)?.summary).toMatchObject({
      status: 'over',
      players: [{ countries: 0, lives: 0 }],
    })
  })
})
