import {
  DEFAULT_MAP,
  GAMES_PAGE_SIZE,
  roomSettingsSchema,
  MAX_GAMES_PAGE_SIZE,
  gameIdSchema,
  gamesCursorSchema,
  roomCodeSchema,
  tokenSchema,
} from '../shared/protocol.ts'
import { houseCodeSchema } from '../shared/house-protocol.ts'
import type { HouseGames } from '../shared/house-protocol.ts'
import {
  attackIdSchema,
  attackRequestSchema,
  squireRequestSchema,
  battleRequestSchema,
  newWorldSchema,
  worldIdSchema,
} from '../shared/world-protocol.ts'
import type { WorldErrorCode } from '../shared/world-protocol.ts'
import { CLASSIC_FIELD, DEFAULT_PLAYERS } from '../shared/room.ts'
import type { FieldSettings } from '../shared/room.ts'
import type { MapId } from '../shared/world/maps.ts'
import { ARCHIVE_NAME } from './archive.ts'
import type { Env } from './env.ts'
import { newGameId } from './game-id.ts'
import { newHouseCode } from './house-code.ts'
import { isPage, servePage } from './page.ts'
import { newRoomCode } from './room-code.ts'

export { Archive } from './archive.ts'
export { House } from './house.ts'
export { Room } from './room.ts'
export { World } from './world.ts'

/** How often a new room code is tried before giving up: a clash is rare, 160,000 codes are free. */
const CREATE_ATTEMPTS = 10
/** How long a browser may keep the statistics: short, so a game just played soon shows up. */
const STATS_MAX_AGE = 30

/**
 * The Worker: answers /api/*; the pages of the app (server/page.ts) it gets from the files with
 * the full address of the picture of a link in them, and every other address is a file that
 * Cloudflare serves itself.
 *   POST /api/rooms          make a room, answers { code }; the body may say how big the field is
 *                            and how many people play ({ width, height, winLength, players }),
 *                            without one it is classic 3×3 for two; { world: true } makes it a
 *                            room for a world its people play together, on { map } (Europe
 *                            without one)
 *   GET  /api/rooms/:code    answers { exists }
 *   GET  /api/rooms/:code/ws the WebSocket of the room, which is a Durable Object
 *   POST /api/houses         make a house, answers { code }, six digits
 *   GET  /api/houses/:code   answers { exists }
 *   GET  /api/houses/:code/ws the WebSocket of the house, which is a Durable Object
 *   GET  /api/houses/:code/games the newest games played in the rooms of the house, from the
 *                            archive
 *   GET  /api/games/:id      a finished game as it was kept, for anyone who has the id; a battle
 *                            of a world says which world (worldId)
 *   GET  /api/games          the games of the browser whose token is in the X-Player-Token header
 *                            (never in the address), newest first, ?before=<next> and ?limit=<n>
 *   GET  /api/worlds         the worlds of the browser whose token is in the header, the one
 *                            changed last first, from the archive
 *   POST /api/worlds         make a world for the browser whose token is in the header, answers
 *                            { id }; the body says the map (Europe without one), the field,
 *                            the country and the shape
 *   GET  /api/worlds/:id     the world, for anyone with the id; with a token also which player
 *                            that browser is
 *   GET  /api/worlds/:id/ws  the WebSocket of the world: who is there, and the challenges
 *   POST /api/worlds/:id/squires          name { country } of the player a squire, answers the world
 *   POST /api/worlds/:id/attacks          begin an attack on { country } with { helper } (a squire,
 *                            null for alone, none for an app from before squires), answers the
 *                            attack, or the challenge sent to the player who owns it
 *   POST /api/worlds/:id/attacks/:attack  hand in the { moves } of its battle, answers the world
 *                            and the game's id
 */
export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url)
    const parts = url.pathname.split('/').filter(Boolean) // ['api', 'rooms', code?, 'ws'?]
    if (parts[0] !== 'api') {
      return isPage(url.pathname) ? servePage(request, env) : notFound()
    }

    if (parts[1] === 'health' && parts.length === 2) return Response.json({ status: 'ok' })
    if (parts[1] === 'games') return getGame(parts, request, env)
    if (parts[1] === 'stats' && parts.length === 2) return getStats(request, env)
    if (parts[1] === 'stats' && parts[2] === 'mine' && parts.length === 3)
      return getOwnStats(request, env)
    if (parts[1] === 'houses') return houses(parts, request, env)
    if (parts[1] === 'worlds') return worlds(parts, request, env)
    if (parts[1] !== 'rooms') return notFound()

    if (parts.length === 2) {
      if (request.method !== 'POST') return methodNotAllowed('POST')
      return createRoom(request, env)
    }

    const code = roomCodeSchema.safeParse(parts[2])
    if (!code.success) return notFound()
    const room = env.ROOM.getByName(code.data)

    if (parts.length === 3) {
      if (request.method !== 'GET') return methodNotAllowed('GET')
      return Response.json({ exists: await room.exists() })
    }

    if (parts.length === 4 && parts[3] === 'ws') {
      return refusedSocket(request) ?? room.fetch(request)
    }
    return notFound()
  },
} satisfies ExportedHandler<Env>

/**
 * Why a request for a WebSocket is refused, or null when it may go on: it must ask for one, and a
 * browser says which site opened the socket; only this site may, or any page could use ours.
 */
function refusedSocket(request: Request): Response | null {
  if (request.headers.get('Upgrade') !== 'websocket') {
    return new Response('Expected a WebSocket', { status: 426 })
  }
  const origin = request.headers.get('Origin')
  if (origin !== null && new URL(origin).host !== new URL(request.url).host) {
    return new Response('Wrong origin', { status: 403 })
  }
  return null
}

/** /api/houses: make one, ask whether one exists, or open its WebSocket. */
async function houses(parts: string[], request: Request, env: Env): Promise<Response> {
  if (parts.length === 2) {
    if (request.method !== 'POST') return methodNotAllowed('POST')
    for (let attempt = 0; attempt < CREATE_ATTEMPTS; attempt++) {
      const code = newHouseCode()
      if (await env.HOUSE.getByName(code).create(code)) {
        return Response.json({ code }, { status: 201 })
      }
    }
    return Response.json({ error: 'no-free-code' }, { status: 503 })
  }

  const code = houseCodeSchema.safeParse(parts[2])
  if (!code.success) return notFound()
  const house = env.HOUSE.getByName(code.data)
  if (parts.length === 3) {
    if (request.method !== 'GET') return methodNotAllowed('GET')
    return Response.json({ exists: await house.exists() })
  }
  if (parts.length === 4 && parts[3] === 'ws') return refusedSocket(request) ?? house.fetch(request)
  if (parts.length === 4 && parts[3] === 'games') {
    if (request.method !== 'GET') return methodNotAllowed('GET')
    const id = await house.archiveId()
    if (id === null) return notFound()
    const games = await env.ARCHIVE.getByName(ARCHIVE_NAME).houseGames(id)
    // The list changes with every game the house's rooms finish.
    return Response.json({ games } satisfies HouseGames, {
      headers: { 'Cache-Control': 'no-store' },
    })
  }
  return notFound()
}

/** The HTTP status of each refusal of a world. */
const WORLD_STATUS: Readonly<Record<WorldErrorCode, number>> = {
  'no-token': 401,
  'bad-request': 400,
  'invalid-message': 400,
  'not-joined': 400,
  'no-challenge': 409,
  'bad-world': 400,
  'bad-game': 400,
  'not-player': 403,
  'no-world': 404,
  'no-battle': 409,
  'world-over': 409,
  out: 409,
  own: 409,
  'not-neighbour': 409,
  busy: 409,
  locked: 409,
  helper: 409,
  'not-yours': 409,
  start: 409,
  already: 409,
}

function worldError(error: WorldErrorCode): Response {
  return Response.json({ error }, { status: WORLD_STATUS[error] })
}

/** What a browser in a world is told: only for that browser, so no cache may keep it. */
function privately(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

/**
 * /api/worlds: list the ones of this browser, make one, look at one, begin an attack and hand its
 * battle in. Everything but looking needs the browser's token; the world itself checks the rules
 * (world-session.ts).
 */
async function worlds(parts: string[], request: Request, env: Env): Promise<Response> {
  const header = request.headers.get('X-Player-Token')
  const parsedToken = tokenSchema.safeParse(header)
  const token = parsedToken.success ? parsedToken.data : null

  if (parts.length === 2 && request.method === 'GET') {
    if (token === null) return worldError('no-token')
    // From the archive alone: no world is asked. What one browser plays is for that browser only.
    return privately(await env.ARCHIVE.getByName(ARCHIVE_NAME).listWorlds(token))
  }

  if (parts.length === 2) {
    if (request.method !== 'POST') return methodNotAllowed('GET, POST')
    if (token === null) return worldError('no-token')
    const settings = newWorldSchema.safeParse(await jsonOf(request))
    if (!settings.success) return worldError('bad-world')
    for (let attempt = 0; attempt < CREATE_ATTEMPTS; attempt++) {
      const id = newGameId()
      const made = await env.WORLD.getByName(id).create(id, token, settings.data)
      if (made.ok) return privately({ id }, 201)
      if (made.error !== 'taken') return worldError(made.error)
    }
    return Response.json({ error: 'no-free-code' }, { status: 503 })
  }

  const id = worldIdSchema.safeParse(parts[2])
  if (!id.success) return worldError('no-world')
  const world = env.WORLD.getByName(id.data)

  if (parts.length === 3) {
    if (request.method !== 'GET') return methodNotAllowed('GET')
    const seen = await world.view(token)
    if (!seen.ok) return worldError(seen.error)
    // With a token the answer says which player this browser is: for that browser only.
    return header === null ? Response.json(seen.world) : privately(seen.world)
  }

  if (parts.length === 4 && parts[3] === 'ws') return refusedSocket(request) ?? world.fetch(request)
  if (parts[3] === 'squires' && parts.length === 4) {
    if (request.method !== 'POST') return methodNotAllowed('POST')
    if (token === null) return worldError('no-token')
    const named = squireRequestSchema.safeParse(await jsonOf(request))
    if (!named.success) return worldError('bad-request')
    const done = await world.nameSquire(token, named.data.country)
    return done.ok ? privately(done.world) : worldError(done.error)
  }
  if (parts[3] !== 'attacks' || parts.length > 5) return notFound()
  if (request.method !== 'POST') return methodNotAllowed('POST')
  if (token === null) return worldError('no-token')

  if (parts.length === 4) {
    const asked = attackRequestSchema.safeParse(await jsonOf(request))
    if (!asked.success) return worldError('bad-request')
    const begun = await world.attack(token, asked.data.country, asked.data.helper)
    return begun.ok ? privately(begun.answer, 201) : worldError(begun.error)
  }

  const attack = attackIdSchema.safeParse(parts[4])
  if (!attack.success) return worldError('no-battle')
  const battle = battleRequestSchema.safeParse(await jsonOf(request))
  if (!battle.success) return worldError('bad-game')
  const handed = await world.handIn(token, attack.data, battle.data.moves)
  return handed.ok ? privately(handed.answer) : worldError(handed.error)
}

/** The body of a request as JSON; undefined when it is none, which no schema takes. */
async function jsonOf(request: Request): Promise<unknown> {
  try {
    return JSON.parse(await request.text())
  } catch {
    return undefined
  }
}

async function getGame(parts: string[], request: Request, env: Env): Promise<Response> {
  if (parts.length === 2) return listGames(request, env)
  const id = gameIdSchema.safeParse(parts[2])
  if (parts.length !== 3 || !id.success) return notFound()
  if (request.method !== 'GET') return methodNotAllowed('GET')
  const game = await env.ARCHIVE.getByName(ARCHIVE_NAME).get(id.data)
  return game ? Response.json(game) : notFound()
}

async function getStats(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed('GET')
  const stats = await env.ARCHIVE.getByName(ARCHIVE_NAME).stats()
  // Only counts and shapes, the same for everyone: a browser may keep it for a moment.
  return Response.json(stats, {
    headers: { 'Cache-Control': `public, max-age=${STATS_MAX_AGE.toString()}` },
  })
}

async function getOwnStats(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed('GET')
  const token = tokenSchema.safeParse(request.headers.get('X-Player-Token'))
  if (!token.success) return Response.json({ error: 'no-token' }, { status: 401 })
  const stats = await env.ARCHIVE.getByName(ARCHIVE_NAME).ownStats(token.data)
  // What one browser played is for that browser only: no cache may keep it for someone else.
  return Response.json(stats, { headers: { 'Cache-Control': 'private, no-store' } })
}

async function listGames(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed('GET')
  const token = tokenSchema.safeParse(request.headers.get('X-Player-Token'))
  if (!token.success) return Response.json({ error: 'no-token' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const before = searchParams.get('before') ?? undefined
  if (before !== undefined && !gamesCursorSchema.safeParse(before).success) return badRequest()
  const asked = searchParams.get('limit')
  const limit = asked === null ? GAMES_PAGE_SIZE : Number(asked)
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_GAMES_PAGE_SIZE) return badRequest()

  const page = await env.ARCHIVE.getByName(ARCHIVE_NAME).list(token.data, limit, before)
  // What one browser played is for that browser only: no cache may keep it for someone else.
  return Response.json(page, { headers: { 'Cache-Control': 'private, no-store' } })
}

function badRequest(): Response {
  return Response.json({ error: 'bad-request' }, { status: 400 })
}

async function createRoom(request: Request, env: Env): Promise<Response> {
  const settings = await settingsOfRequest(request)
  if (!settings) return Response.json({ error: 'bad-field' }, { status: 400 })
  for (let attempt = 0; attempt < CREATE_ATTEMPTS; attempt++) {
    const code = newRoomCode()
    const room = env.ROOM.getByName(code)
    const { field, players, world, tools, easier } = settings
    if (await room.create(code, field, players, world, tools, easier)) {
      return Response.json({ code }, { status: 201 })
    }
  }
  return Response.json({ error: 'no-free-code' }, { status: 503 })
}

/** What a request asks for: a classic room for two without a body; null when it is no room. */
async function settingsOfRequest(request: Request): Promise<{
  field: FieldSettings
  players: number
  world?: MapId
  tools?: true
  easier?: true
} | null> {
  const text = await request.text()
  if (text.trim() === '') return { field: CLASSIC_FIELD, players: DEFAULT_PLAYERS }
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return null
  }
  const parsed = roomSettingsSchema.safeParse(json)
  if (!parsed.success) return null
  const { players, world, map = DEFAULT_MAP, easier, tools, ...field } = parsed.data
  return {
    field,
    players: players ?? DEFAULT_PLAYERS,
    ...(world === true ? { world: map } : {}),
    ...(easier === true ? { easier } : {}),
    ...(tools === true ? { tools } : {}),
  }
}

function notFound(): Response {
  return Response.json({ error: 'not-found' }, { status: 404 })
}

function methodNotAllowed(allow: string): Response {
  return Response.json({ error: 'method-not-allowed' }, { status: 405, headers: { Allow: allow } })
}
