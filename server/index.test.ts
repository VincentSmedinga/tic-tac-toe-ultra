import { describe, expect, it } from 'vitest'
import type { MapId } from '../shared/world/maps.ts'
import { computeOwnStats, computeStats } from '../shared/stats.ts'
import worker from './index.ts'
import type { Env } from './env.ts'
import { houseGamesSchema } from '../shared/house-protocol.ts'
import { worldListSchema } from '../shared/world-protocol.ts'
import { WorldSession } from './world-session.ts'
import type { WorldData } from './world-session.ts'

/** The rooms of a fake Cloudflare: a list of codes, and what a request to a room answers. */
const STORED = {
  id: 'abcdefghijklmnop',
  finishedAt: 1,
  config: { width: 3, height: 3, winLength: 3, players: ['X', 'O'] },
  moves: [],
  players: [{ id: 'X' }, { id: 'O' }],
  result: { kind: 'draw' },
}

/** A game of a house's room, as the archive lists it. */
const HOUSE_GAME = {
  id: 'housegamehousega',
  finishedAt: 1,
  players: [
    { id: 'cross', name: 'Anna' },
    { id: 'circle', name: 'Bas' },
  ],
  result: { kind: 'won', winner: 'cross' },
  width: 3,
  height: 3,
  moves: 5,
}

/** A battle of a world, as the archive answers it: with its world. */
const BATTLE = { ...STORED, id: 'battlebattlebatt', worldId: 'worldworldworldw' }

/**
 * A world of a browser, as the archive lists it: kept before worlds named their map, so with none.
 */
const LISTED = {
  id: 'worldworldworldw',
  field: { width: 7, height: 7, winLength: 5 },
  players: [{ id: '1', shape: 'cross', name: '', country: 'NLD', lives: 3, countries: 1 }],
  owners: { NLD: { kind: 'player', id: '1' } },
  status: 'going',
  startedAt: 1,
  endedAt: null,
  you: '1',
  changedAt: 2,
}

const STATS = computeStats([], 0)
const OWN = computeOwnStats([])
const askedFor: string[] = []

/** A world behind a fake Durable Object: the real session, with its data in memory. */
function fakeWorld() {
  let data: WorldData | null = null
  let ids = 0
  return new WorldSession({
    load: () => data,
    save: (next) => {
      data = next
    },
    now: () => 1_700_000_000_000,
    hash: (token) => Promise.resolve(`hash-of-${token}`),
    newId: () => `id${String((ids += 1)).padStart(14, '0')}`,
    archive: () => Promise.resolve(),
    summarise: () => undefined,
    sockets: () => [],
    attach: () => undefined,
    send: () => undefined,
    close: () => undefined,
    wakeAt: () => undefined,
    makeRoom: () => Promise.resolve(null),
  })
}

function fakeEnv(existing: readonly string[] = []) {
  const worlds = new Map<string, WorldSession>()
  const rooms = new Set(existing)
  const houses = new Set(existing)
  const forwarded: Request[] = []
  const fields: unknown[] = []
  const seatCounts: number[] = []
  const forWorlds: (MapId | undefined)[] = []
  const forTools: (true | undefined)[] = []
  const forEasier: (true | undefined)[] = []
  const listed: { token: string; limit: number; before?: string | undefined }[] = []
  const worldsAsked: string[] = []
  const env = {
    ARCHIVE: {
      getByName: () => ({
        stats: () => Promise.resolve(STATS),
        ownStats: (token: string) => {
          askedFor.push(token)
          return Promise.resolve(OWN)
        },
        get: (id: string) =>
          Promise.resolve(id === STORED.id ? STORED : id === BATTLE.id ? BATTLE : null),
        listWorlds: (token: string) => {
          worldsAsked.push(token)
          return Promise.resolve({ worlds: [LISTED] })
        },
        list: (token: string, limit: number, before?: string) => {
          listed.push({ token, limit, before })
          return Promise.resolve({ games: [] })
        },
        houseGames: (id: string) => Promise.resolve(id === 'house-of-123456' ? [HOUSE_GAME] : []),
      }),
    },
    HOUSE: {
      getByName: (code: string) => ({
        create: (newCode: string) => {
          if (houses.has(code)) return Promise.resolve(false)
          houses.add(newCode)
          return Promise.resolve(true)
        },
        exists: () => Promise.resolve(houses.has(code)),
        archiveId: () => Promise.resolve(houses.has(code) ? `house-of-${code}` : null),
        fetch: (request: Request) => {
          forwarded.push(request)
          return Promise.resolve(new Response(null, { status: houses.has(code) ? 200 : 404 }))
        },
      }),
    },
    WORLD: {
      getByName: (id: string) => {
        const world = worlds.get(id) ?? fakeWorld()
        worlds.set(id, world)
        // The socket goes to the Durable Object itself, which isn't here: only that it got there.
        return Object.assign(world, {
          fetch: (request: Request) => {
            forwarded.push(request)
            return Promise.resolve(new Response(null, { status: 200 }))
          },
        })
      },
    },
    ROOM: {
      getByName: (code: string) => ({
        create: (
          newCode: string,
          field: unknown,
          seats: number,
          world?: MapId,
          tools?: true,
          easier?: true,
        ) => {
          if (rooms.has(code)) return Promise.resolve(false)
          rooms.add(newCode)
          fields.push(field)
          seatCounts.push(seats)
          forWorlds.push(world)
          forTools.push(tools)
          forEasier.push(easier)
          return Promise.resolve(true)
        },
        exists: () => Promise.resolve(rooms.has(code)),
        fetch: (request: Request) => {
          forwarded.push(request)
          return Promise.resolve(new Response(null, { status: rooms.has(code) ? 200 : 404 }))
        },
      }),
    },
  } as unknown as Env
  return {
    env,
    rooms,
    houses,
    worlds,
    forwarded,
    listed,
    worldsAsked,
    fields,
    seatCounts,
    forWorlds,
    forTools,
    forEasier,
  }
}

const call = (path: string, init?: RequestInit, env = fakeEnv().env) =>
  worker.fetch(new Request(`https://game.example${path}`, init) as never, env)

describe('the Worker', () => {
  it('says it is up on /api/health', async () => {
    const response = await call('/api/health')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ status: 'ok' })
  })

  it('answers any other address under /api with a 404', async () => {
    for (const path of ['/api/nope', '/api/rooms/abcd', '/api/rooms/BCDF/other']) {
      expect((await call(path)).status).toBe(404)
    }
  })
})

describe('making a room', () => {
  it('answers with a code of four consonants, and the room exists', async () => {
    const { env, rooms } = fakeEnv()
    const response = await call('/api/rooms', { method: 'POST' }, env)
    expect(response.status).toBe(201)
    const { code } = await response.json<{ code: string }>()
    expect(code).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{4}$/)
    expect(rooms.has(code)).toBe(true)
  })

  it('is only for POST', async () => {
    const response = await call('/api/rooms')
    expect(response.status).toBe(405)
    expect(response.headers.get('Allow')).toBe('POST')
  })
})

describe('making a room with a field of its own', () => {
  const post = (body: BodyInit | undefined, env = fakeEnv().env) =>
    call('/api/rooms', { method: 'POST', body }, env)

  it('makes a classic room when nothing is asked for', async () => {
    const { env, fields } = fakeEnv()
    expect((await post(undefined, env)).status).toBe(201)
    expect(fields).toEqual([{ width: 3, height: 3, winLength: 3 }])
  })

  it('makes a room on an outline, and none on a changed one', async () => {
    const { env, fields } = fakeEnv()
    const pyramid = { width: 13, height: 7, winLength: 5, outline: 'pyramid' }
    expect((await post(JSON.stringify(pyramid), env)).status).toBe(201)
    expect((await post(JSON.stringify({ ...pyramid, height: 9 }), env)).status).toBe(400)
    expect(fields).toEqual([pyramid])
  })

  it('makes a room with tools on a field of more than 36 cells, and never for a world', async () => {
    const { env, forTools } = fakeEnv()
    const big = { width: 7, height: 7, winLength: 5, tools: true }
    expect((await post(JSON.stringify(big), env)).status).toBe(201)
    const small = { width: 5, height: 5, winLength: 4, tools: true }
    expect((await post(JSON.stringify(small), env)).status).toBe(400)
    expect((await post(JSON.stringify({ ...big, world: true }), env)).status).toBe(400)
    expect(forTools).toEqual([true])
  })

  it('makes a room for a world on a field a world takes, for at most eight', async () => {
    const { env, forWorlds, seatCounts } = fakeEnv()
    const field = { width: 7, height: 7, winLength: 5 }
    expect((await post(JSON.stringify({ ...field, players: 3, world: true }), env)).status).toBe(
      201,
    )
    expect((await post(JSON.stringify(field), env)).status).toBe(201)
    expect(forWorlds).toEqual(['europe', undefined])
    expect(seatCounts).toEqual([3, 2])
    // 3 × 3 is no field for a world, and a world has no ninth player.
    const small = { width: 3, height: 3, winLength: 3, world: true }
    expect((await post(JSON.stringify(small), env)).status).toBe(400)
    const many = { width: 15, height: 15, winLength: 5, players: 9, world: true }
    expect((await post(JSON.stringify(many), env)).status).toBe(400)
    expect((await post(JSON.stringify({ ...many, players: 8 }), env)).status).toBe(201)
    expect((await post(JSON.stringify({ ...field, world: false }), env)).status).toBe(400)
  })

  it('makes a room for a world on the map it asks for, Europe without one (#182)', async () => {
    const { env, forWorlds } = fakeEnv()
    const game = { width: 7, height: 7, winLength: 5 }
    const field = { ...game, world: true }
    expect((await post(JSON.stringify({ ...field, map: 'asia' }), env)).status).toBe(201)
    expect((await post(JSON.stringify({ ...field, map: 'europe' }), env)).status).toBe(201)
    expect((await post(JSON.stringify({ ...field, map: 'eurasia' }), env)).status).toBe(201)
    expect(forWorlds).toEqual(['asia', 'europe', 'eurasia'])
    // A map that isn't one, or a map for one game.
    expect((await post(JSON.stringify({ ...field, map: 'africa' }), env)).status).toBe(400)
    expect((await post(JSON.stringify({ ...game, map: 'asia' }), env)).status).toBe(400)
  })

  it('makes a room for an easier world, and refuses easier for one game', async () => {
    const { env, forEasier } = fakeEnv()
    const game = { width: 7, height: 7, winLength: 5 }
    const field = { ...game, world: true }
    expect((await post(JSON.stringify({ ...field, easier: true }), env)).status).toBe(201)
    expect((await post(JSON.stringify(field), env)).status).toBe(201)
    expect(forEasier).toEqual([true, undefined])
    expect((await post(JSON.stringify({ ...game, easier: true }), env)).status).toBe(400)
    expect((await post(JSON.stringify({ ...field, easier: false }), env)).status).toBe(400)
  })

  it('makes the room for two when nothing is said about how many play', async () => {
    const { env, seatCounts } = fakeEnv()
    await post(undefined, env)
    await post(JSON.stringify({ width: 7, height: 7, winLength: 5 }), env)
    expect(seatCounts).toEqual([2, 2])
  })

  it('makes the room for as many people as was asked, up to twelve', async () => {
    const { env, seatCounts, fields } = fakeEnv()
    for (const players of [2, 5, 12]) {
      const response = await post(
        JSON.stringify({ width: 9, height: 9, winLength: 5, players }),
        env,
      )
      expect(response.status).toBe(201)
    }
    expect(seatCounts).toEqual([2, 5, 12])
    // The number of people is not part of the field.
    expect(fields[0]).toEqual({ width: 9, height: 9, winLength: 5 })
  })

  it('refuses a room for one person, for thirteen, or for half a person', async () => {
    const { env, rooms } = fakeEnv()
    for (const players of [0, 1, 13, 2.5, 'many']) {
      const response = await post(
        JSON.stringify({ width: 7, height: 7, winLength: 5, players }),
        env,
      )
      expect(response.status, String(players)).toBe(400)
    }
    expect(rooms.size).toBe(0)
  })

  it('refuses a room for more people than its field takes', async () => {
    const { env, rooms } = fakeEnv()
    for (const body of [
      { width: 3, height: 3, winLength: 3, players: 4 },
      { width: 7, height: 7, winLength: 5, players: 10 },
      { width: 9, height: 9, winLength: 5, outline: 'plus', players: 10 },
    ]) {
      const response = await post(JSON.stringify(body), env)
      expect(response.status, JSON.stringify(body)).toBe(400)
      expect(await response.json()).toEqual({ error: 'bad-field' })
    }
    expect(rooms.size).toBe(0)
    const fits = await post(JSON.stringify({ width: 3, height: 3, winLength: 3, players: 3 }), env)
    expect(fits.status).toBe(201)
  })

  it('makes the room with the field that was asked for', async () => {
    const { env, fields } = fakeEnv()
    const response = await post(JSON.stringify({ width: 7, height: 9, winLength: 5 }), env)
    expect(response.status).toBe(201)
    expect(fields).toEqual([{ width: 7, height: 9, winLength: 5 }])
  })

  it('makes a room with an even number in a row', async () => {
    const { env, fields } = fakeEnv()
    const response = await post(JSON.stringify({ width: 5, height: 5, winLength: 4 }), env)
    expect(response.status).toBe(201)
    expect(fields).toEqual([{ width: 5, height: 5, winLength: 4 }])
  })

  it('refuses a field that is too big, even-sided, too long a row or no field at all, and makes no room', async () => {
    const { env, rooms } = fakeEnv()
    for (const body of [
      { width: 21, height: 3, winLength: 3 },
      { width: 4, height: 3, winLength: 3 },
      { width: 5, height: 5, winLength: 6 },
      { width: 3, height: 3, winLength: 5 },
      { width: 3 },
      'nonsense',
      [],
    ]) {
      const response = await post(JSON.stringify(body), env)
      expect(response.status, JSON.stringify(body)).toBe(400)
      expect(await response.json()).toEqual({ error: 'bad-field' })
    }
    expect((await post('{not json', env)).status).toBe(400)
    expect(rooms.size).toBe(0)
  })
})

describe('asking for a room', () => {
  it('says whether it exists', async () => {
    const { env } = fakeEnv(['BCDF'])
    expect(await (await call('/api/rooms/BCDF', undefined, env)).json()).toEqual({ exists: true })
    expect(await (await call('/api/rooms/GHJK', undefined, env)).json()).toEqual({ exists: false })
  })
})

describe('the WebSocket of a room', () => {
  const upgrade = { headers: { Upgrade: 'websocket' } }

  it('is handed to the room', async () => {
    const { env, forwarded } = fakeEnv(['BCDF'])
    const response = await call('/api/rooms/BCDF/ws', upgrade, env)
    expect(response.status).toBe(200)
    expect(forwarded).toHaveLength(1)
  })

  it('is refused without an Upgrade header', async () => {
    expect((await call('/api/rooms/BCDF/ws')).status).toBe(426)
  })

  it('is refused for a page of another site, and allowed for this one or for no page at all', async () => {
    const { env } = fakeEnv(['BCDF'])
    const from = (origin: string) => ({ headers: { Upgrade: 'websocket', Origin: origin } })
    expect((await call('/api/rooms/BCDF/ws', from('https://evil.example'), env)).status).toBe(403)
    expect((await call('/api/rooms/BCDF/ws', from('https://game.example'), env)).status).toBe(200)
    expect((await call('/api/rooms/BCDF/ws', upgrade, env)).status).toBe(200)
  })

  it('is a 404 for a code that is no code, and for a room that does not exist', async () => {
    expect((await call('/api/rooms/abc/ws', upgrade)).status).toBe(404)
    expect((await call('/api/rooms/GHJK/ws', upgrade)).status).toBe(404)
  })
})

describe('a finished game', () => {
  it('is answered for anyone who has the id', async () => {
    const response = await call(`/api/games/${STORED.id}`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(STORED)
  })

  it('says the world of a battle of a world', async () => {
    const response = await call(`/api/games/${BATTLE.id}`)
    expect(await response.json()).toMatchObject({ id: BATTLE.id, worldId: BATTLE.worldId })
  })

  it('is a 404 for an id nothing was kept under, and for something that is no id', async () => {
    expect((await call('/api/games/zzzzzzzzzzzzzzzz')).status).toBe(404)
    expect((await call('/api/games/short')).status).toBe(404)
    expect((await call(`/api/games/${STORED.id}/more`)).status).toBe(404)
  })

  it('is only for GET', async () => {
    const response = await call(`/api/games/${STORED.id}`, { method: 'POST' })
    expect(response.status).toBe(405)
  })
})

describe('the worlds of a browser', () => {
  const TOKEN = 'abcdefghijklmnopqrstuvwx'
  const ask = (token: string | null = TOKEN, env = fakeEnv().env, query = '') =>
    call(
      `/api/worlds${query}`,
      token === null ? undefined : { headers: { 'X-Player-Token': token } },
      env,
    )

  it('are answered from the archive in one call, without asking any world', async () => {
    const { env, worlds, worldsAsked } = fakeEnv()
    const response = await ask(TOKEN, env)
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body).toEqual({ worlds: [LISTED] })
    // A summary kept before worlds named their map is Europe.
    expect(worldListSchema.parse(body).worlds[0]?.map).toBe('europe')
    expect(worldsAsked).toEqual([TOKEN])
    expect(worlds.size).toBe(0)
  })

  it('are never kept by a cache that others use', async () => {
    expect((await ask()).headers.get('Cache-Control')).toBe('private, no-store')
  })

  it('are refused without a token, or with one that is no token, also one in the address', async () => {
    const { env, worldsAsked } = fakeEnv()
    for (const response of [
      await ask(null, env),
      await ask('short', env),
      await ask(null, env, `?token=${TOKEN}`),
    ]) {
      expect(response.status).toBe(401)
      expect(await response.json()).toEqual({ error: 'no-token' })
    }
    expect(worldsAsked).toEqual([])
  })
})

describe('the games of a browser', () => {
  const TOKEN = 'abcdefghijklmnopqrstuvwx'
  const ask = (query = '', token: string | null = TOKEN, env = fakeEnv().env) =>
    call(
      `/api/games${query}`,
      token === null ? undefined : { headers: { 'X-Player-Token': token } },
      env,
    )

  it('is asked for with the token in a header, and the first page is 20 games', async () => {
    const { env, listed } = fakeEnv()
    const response = await ask('', TOKEN, env)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ games: [] })
    expect(listed).toEqual([{ token: TOKEN, limit: 20, before: undefined }])
  })

  it('is never kept by a cache that others use', async () => {
    expect((await ask()).headers.get('Cache-Control')).toBe('private, no-store')
  })

  it('passes on the page asked for', async () => {
    const { env, listed } = fakeEnv()
    await ask('?limit=5&before=1700000000000.abcdefghijklmnop', TOKEN, env)
    expect(listed).toEqual([{ token: TOKEN, limit: 5, before: '1700000000000.abcdefghijklmnop' }])
  })

  it('is refused without a token, or with one that is no token', async () => {
    expect((await ask('', null)).status).toBe(401)
    expect((await ask('', 'short')).status).toBe(401)
  })

  it('is refused for a page that makes no sense', async () => {
    for (const query of ['?limit=0', '?limit=51', '?limit=abc', '?before=nonsense']) {
      expect((await ask(query)).status).toBe(400)
    }
  })

  it('is only for GET, and the token is never read from the address', async () => {
    expect((await call('/api/games', { method: 'POST' })).status).toBe(405)
    expect((await ask(`?token=${TOKEN}`, null)).status).toBe(401)
  })
})

describe('GET /api/stats', () => {
  it('answers the statistics of the archive, for a short while to every browser', async () => {
    const response = await call('/api/stats')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(STATS)
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=30')
  })

  it('needs no token and takes none', async () => {
    const response = await call('/api/stats', { headers: { 'X-Player-Token': 'x'.repeat(20) } })
    expect(response.status).toBe(200)
  })

  it('is only for GET and has nothing below it', async () => {
    expect((await call('/api/stats', { method: 'POST' })).status).toBe(405)
    expect((await call('/api/stats/more')).status).toBe(404)
  })
})

describe('GET /api/stats/mine', () => {
  const TOKEN = 'abcdefghijklmnopqrstuvwx'
  const ask = (token: string | null = TOKEN, init: RequestInit = {}) =>
    call('/api/stats/mine', {
      ...init,
      headers: token === null ? new Headers() : new Headers({ 'X-Player-Token': token }),
    })

  it('counts the games of the browser whose token is in the header', async () => {
    const response = await ask()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(OWN)
    expect(askedFor).toContain(TOKEN)
  })

  it('is never kept by a cache that others use', async () => {
    expect((await ask()).headers.get('Cache-Control')).toBe('private, no-store')
  })

  it('is refused without a token, with one that is no token, and with one in the address', async () => {
    expect((await ask(null)).status).toBe(401)
    expect((await ask('short')).status).toBe(401)
    expect((await call(`/api/stats/mine?token=${TOKEN}`)).status).toBe(401)
  })

  it('is only for GET, and has nothing below it', async () => {
    expect((await ask(TOKEN, { method: 'POST' })).status).toBe(405)
    expect((await call('/api/stats/mine/more')).status).toBe(404)
    expect((await call('/api/stats/other')).status).toBe(404)
  })
})

describe('a house', () => {
  it('is made with a code of six digits, and then exists', async () => {
    const { env, houses } = fakeEnv()
    const response = await call('/api/houses', { method: 'POST' }, env)
    expect(response.status).toBe(201)
    const { code } = await response.json<{ code: string }>()
    expect(code).toMatch(/^\d{6}$/)
    expect(houses.has(code)).toBe(true)
    const asked = await call(`/api/houses/${code}`, undefined, env)
    expect(await asked.json()).toEqual({ exists: true })
  })

  it('is only made with POST, and only asked about with GET', async () => {
    expect((await call('/api/houses')).status).toBe(405)
    expect((await call('/api/houses/123456', { method: 'POST' })).status).toBe(405)
  })

  it('says when a house does not exist, and knows no code that is not six digits', async () => {
    expect(await (await call('/api/houses/123456')).json()).toEqual({ exists: false })
    for (const path of ['/api/houses/12345', '/api/houses/BCDF', '/api/houses/123456/other']) {
      expect((await call(path)).status, path).toBe(404)
    }
  })

  it('lists the games of its rooms from the archive, by its id there, and none of a house that is gone', async () => {
    const { env } = fakeEnv(['123456'])
    const response = await call('/api/houses/123456/games', undefined, env)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(houseGamesSchema.parse(await response.json())).toEqual({ games: [HOUSE_GAME] })
    expect((await call('/api/houses/654321/games', undefined, env)).status).toBe(404)
    expect((await call('/api/houses/123456/games', { method: 'POST' }, env)).status).toBe(405)
  })

  it('hands its WebSocket to the house, from this site only', async () => {
    const { env, forwarded } = fakeEnv(['123456'])
    const upgrade = { Upgrade: 'websocket' }
    expect((await call('/api/houses/123456/ws', undefined, env)).status).toBe(426)
    const elsewhere = { ...upgrade, Origin: 'https://evil.example' }
    expect((await call('/api/houses/123456/ws', { headers: elsewhere }, env)).status).toBe(403)
    const here = { ...upgrade, Origin: 'https://game.example' }
    expect((await call('/api/houses/123456/ws', { headers: here }, env)).status).toBe(200)
    expect(forwarded).toHaveLength(1)
  })
})

describe('a world', () => {
  const TOKEN = 'token-of-anna-0001'
  const NEW = { field: { width: 7, height: 7, winLength: 5 }, country: 'NLD', shape: 'cross' }
  const json = (body: unknown, token: string | null = TOKEN) => ({
    method: 'POST',
    body: JSON.stringify(body),
    headers: token === null ? new Headers() : new Headers({ 'X-Player-Token': token }),
  })

  async function made() {
    const { env, worlds, forwarded } = fakeEnv()
    const response = await call('/api/worlds', json(NEW), env)
    expect(response.status).toBe(201)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    const { id } = await response.json<{ id: string }>()
    return { env, worlds, forwarded, id }
  }

  it('is made with an id of 16 URL-safe characters, and then shown to anyone who has it', async () => {
    const { env, worlds, id } = await made()
    expect(id).toMatch(/^[A-Za-z0-9_-]{16}$/)
    expect([...worlds.keys()]).toEqual([id])
    const seen = await call(`/api/worlds/${id}`, undefined, env)
    expect(seen.status).toBe(200)
    expect(seen.headers.get('Cache-Control')).toBeNull()
    const world = await seen.json<{
      id: string
      map: string
      you?: string
      owners: Record<string, unknown>
    }>()
    expect(world.id).toBe(id)
    // Made without a map, as by an app from before maps: Europe.
    expect(world.map).toBe('europe')
    expect(world.you).toBeUndefined()
    expect(world.owners.NLD).toEqual({ kind: 'player', id: '1' })
    expect(JSON.stringify(world)).not.toContain(TOKEN)
  })

  it('says to the browser with a token which player it is, and then no cache may keep it', async () => {
    const { env, id } = await made()
    for (const token of [TOKEN, 'token-of-somebody-else']) {
      const seen = await call(`/api/worlds/${id}`, { headers: { 'X-Player-Token': token } }, env)
      expect(seen.headers.get('Cache-Control')).toBe('private, no-store')
      const { you } = await seen.json<{ you?: string }>()
      expect(you).toBe(token === TOKEN ? '1' : undefined)
    }
  })

  it('is not made without a token, and is bad-world for a small field, a country or shape it does not know', async () => {
    const { env, worlds } = fakeEnv()
    expect((await call('/api/worlds', json(NEW, null), env)).status).toBe(401)
    const bad = [
      { ...NEW, field: { width: 5, height: 7, winLength: 5 } },
      { ...NEW, field: { width: 4, height: 4, winLength: 3 } },
      { ...NEW, country: 'ZZZ' },
      { ...NEW, country: 'nld' },
      { ...NEW, shape: 'unicorn' },
      { ...NEW, map: 'africa' },
      { ...NEW, map: 'asia' },
      'no world',
    ]
    for (const body of bad) {
      const response = await call('/api/worlds', json(body), env)
      expect(response.status, JSON.stringify(body)).toBe(400)
      expect(await response.json()).toEqual({ error: 'bad-world' })
    }
    const other = await call('/api/worlds', { method: 'DELETE' }, env)
    expect(other.status).toBe(405)
    expect(other.headers.get('Allow')).toBe('GET, POST')
    // The field, the country, the shape and the map are checked before a world is asked; the size
    // of the field and whether the country is on the map by the world itself.
    expect(worlds.size).toBe(3)
  })

  it('is made on Eurasia, from a country of either half, with all 93 countries', async () => {
    const { env } = fakeEnv()
    for (const country of ['NLD', 'JPN']) {
      const response = await call('/api/worlds', json({ ...NEW, map: 'eurasia', country }), env)
      expect(response.status).toBe(201)
      const { id } = await response.json<{ id: string }>()
      const seen = await call(`/api/worlds/${id}`, undefined, env)
      const world = await seen.json<{ map: string; owners: Record<string, unknown> }>()
      expect(world.map).toBe('eurasia')
      expect(Object.keys(world.owners)).toHaveLength(93)
    }
  })

  it('is made on the map it names, and says it', async () => {
    const { env } = fakeEnv()
    const response = await call('/api/worlds', json({ ...NEW, map: 'asia', country: 'JPN' }), env)
    expect(response.status).toBe(201)
    const { id } = await response.json<{ id: string }>()
    const seen = await call(`/api/worlds/${id}`, undefined, env)
    const world = await seen.json<{ map: string; owners: Record<string, unknown> }>()
    expect(world.map).toBe('asia')
    expect(world.owners.JPN).toEqual({ kind: 'player', id: '1' })
    expect(Object.keys(world.owners)).toHaveLength(48)
  })

  it('is no-world for an id nothing was made under, and for something that is no id', async () => {
    for (const path of ['/api/worlds/abcdefghijklmnop', '/api/worlds/short']) {
      const response = await call(path)
      expect(response.status, path).toBe(404)
      expect(await response.json()).toEqual({ error: 'no-world' })
    }
  })

  it('begins an attack and takes its battle in', async () => {
    const { env, id } = await made()
    const begun = await call(`/api/worlds/${id}/attacks`, json({ country: 'BEL' }), env)
    expect(begun.status).toBe(201)
    expect(begun.headers.get('Cache-Control')).toBe('private, no-store')
    const attack = await begun.json<{ id: string; shapes: [string, string] }>()
    expect(attack).toMatchObject({
      country: 'BEL',
      defender: { country: 'BEL', level: 'easy', character: 'balanced' },
      shapes: ['cross', 'diamond'],
    })
    const [cross, circle] = attack.shapes
    const moves = [0, 1, 2, 3, 4].flatMap((x) => [
      { player: cross, x, y: 0 },
      ...(x < 4 ? [{ player: circle, x, y: 6 }] : []),
    ])
    const handed = await call(`/api/worlds/${id}/attacks/${attack.id}`, json({ moves }), env)
    expect(handed.status).toBe(200)
    expect(handed.headers.get('Cache-Control')).toBe('private, no-store')
    const answer = await handed.json<{
      gameId: string
      world: { owners: Record<string, unknown> }
    }>()
    expect(answer.gameId).toMatch(/^[A-Za-z0-9_-]{16}$/)
    expect(answer.world.owners.BEL).toEqual({ kind: 'player', id: '1' })
  })

  it('refuses an attack with the code of the rules, or not-player for a token not in the world', async () => {
    const { env, id } = await made()
    const attack = (body: unknown, token: string | null = TOKEN) =>
      call(`/api/worlds/${id}/attacks`, json(body, token), env)
    const own = await attack({ country: 'NLD' })
    expect([own.status, await own.json()]).toEqual([409, { error: 'own' }])
    const far = await attack({ country: 'ESP' })
    expect([far.status, await far.json()]).toEqual([409, { error: 'not-neighbour' }])
    const stranger = await attack({ country: 'BEL' }, 'token-of-somebody-else')
    expect([stranger.status, await stranger.json()]).toEqual([403, { error: 'not-player' }])
    expect((await attack({ country: 'BEL' }, null)).status).toBe(401)
    expect((await attack({ land: 'BEL' })).status).toBe(400)
    const nowhere = await call(
      '/api/worlds/abcdefghijklmnop/attacks',
      json({ country: 'BEL' }),
      env,
    )
    expect([nowhere.status, await nowhere.json()]).toEqual([404, { error: 'no-world' }])
  })

  it('refuses a battle that is no finished game, or of an attack that is not going on', async () => {
    const { env, id } = await made()
    const begun = await call(`/api/worlds/${id}/attacks`, json({ country: 'BEL' }), env)
    const attack = await begun.json<{ id: string }>()
    const handIn = (path: string, body: unknown, token: string | null = TOKEN) =>
      call(`/api/worlds/${id}/attacks/${path}`, json(body, token), env)
    const unfinished = await handIn(attack.id, { moves: [{ player: 'cross', x: 0, y: 0 }] })
    expect([unfinished.status, await unfinished.json()]).toEqual([400, { error: 'bad-game' }])
    expect((await handIn(attack.id, { moves: 'none' })).status).toBe(400)
    const other = await handIn('abcdefghijklmnop', { moves: [] })
    expect([other.status, await other.json()]).toEqual([409, { error: 'no-battle' }])
    const stranger = await handIn(attack.id, { moves: [] }, 'token-of-somebody-else')
    expect([stranger.status, await stranger.json()]).toEqual([403, { error: 'not-player' }])
    expect((await handIn(attack.id, { moves: [] }, null)).status).toBe(401)
  })

  it('refuses a squire it cannot name with the code of the rules, and an attack with a helper that is none', async () => {
    const { env, id } = await made()
    const squire = (body: unknown, token: string | null = TOKEN) =>
      call(`/api/worlds/${id}/squires`, json(body, token), env)
    const start = await squire({ country: 'NLD' })
    expect([start.status, await start.json()]).toEqual([409, { error: 'start' }])
    const notYours = await squire({ country: 'BEL' })
    expect([notYours.status, await notYours.json()]).toEqual([409, { error: 'not-yours' }])
    const stranger = await squire({ country: 'BEL' }, 'token-of-somebody-else')
    expect([stranger.status, await stranger.json()]).toEqual([403, { error: 'not-player' }])
    expect((await squire({ country: 'BEL' }, null)).status).toBe(401)
    expect((await squire({ land: 'BEL' })).status).toBe(400)
    expect((await call(`/api/worlds/${id}/squires`, undefined, env)).status).toBe(405)
    const nowhere = await call(
      '/api/worlds/abcdefghijklmnop/squires',
      json({ country: 'BEL' }),
      env,
    )
    expect([nowhere.status, await nowhere.json()]).toEqual([404, { error: 'no-world' }])

    const attack = (helper: unknown) =>
      call(`/api/worlds/${id}/attacks`, json({ country: 'BEL', helper }), env)
    const notSquire = await attack('NLD')
    expect([notSquire.status, await notSquire.json()]).toEqual([409, { error: 'helper' }])
    expect((await attack(7)).status).toBe(400)
    expect((await attack(null)).status).toBe(201)
  })

  it('names a squire after a win, shows it, and lets it help in the next attack', async () => {
    const { env, id } = await made()
    const begun = await call(`/api/worlds/${id}/attacks`, json({ country: 'BEL' }), env)
    const attack = await begun.json<{ id: string; shapes: [string, string] }>()
    const [cross, circle] = attack.shapes
    const moves = [0, 1, 2, 3, 4].flatMap((x) => [
      { player: cross, x, y: 0 },
      ...(x < 4 ? [{ player: circle, x, y: 6 }] : []),
    ])
    await call(`/api/worlds/${id}/attacks/${attack.id}`, json({ moves }), env)

    const named = await call(`/api/worlds/${id}/squires`, json({ country: 'BEL' }), env)
    expect(named.status).toBe(200)
    expect(named.headers.get('Cache-Control')).toBe('private, no-store')
    expect(await named.json()).toMatchObject({ squires: ['BEL'], you: '1' })
    const again = await call(`/api/worlds/${id}/squires`, json({ country: 'BEL' }), env)
    expect([again.status, await again.json()]).toEqual([409, { error: 'already' }])
    const seen = await call(`/api/worlds/${id}`, undefined, env)
    expect(await seen.json()).toMatchObject({ squires: ['BEL'] })

    const helped = await call(
      `/api/worlds/${id}/attacks`,
      json({ country: 'DEU', helper: 'BEL' }),
      env,
    )
    expect(helped.status).toBe(201)
    expect(await helped.json()).toMatchObject({
      country: 'DEU',
      helpers: { attacker: { country: 'BEL', level: 'easy', character: 'balanced' } },
    })
  })

  it('hands its WebSocket to the world, from this site only', async () => {
    const { env, forwarded, id } = await made()
    const upgrade = { Upgrade: 'websocket' }
    expect((await call(`/api/worlds/${id}/ws`, undefined, env)).status).toBe(426)
    const elsewhere = { ...upgrade, Origin: 'https://evil.example' }
    expect((await call(`/api/worlds/${id}/ws`, { headers: elsewhere }, env)).status).toBe(403)
    const here = { ...upgrade, Origin: 'https://game.example' }
    expect((await call(`/api/worlds/${id}/ws`, { headers: here }, env)).status).toBe(200)
    expect(forwarded).toHaveLength(1)
    expect((await call('/api/worlds/short/ws', { headers: here }, env)).status).toBe(404)
  })

  it('takes only POST for attacks, and knows nothing below them', async () => {
    const { env, id } = await made()
    expect((await call(`/api/worlds/${id}/attacks`, undefined, env)).status).toBe(405)
    expect((await call(`/api/worlds/${id}`, { method: 'POST' }, env)).status).toBe(405)
    expect((await call(`/api/worlds/${id}/other`, undefined, env)).status).toBe(404)
    const deep = `/api/worlds/${id}/attacks/abcdefghijklmnop/more`
    expect((await call(deep, json({ moves: [] }), env)).status).toBe(404)
  })
})
