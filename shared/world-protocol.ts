import { z } from 'zod'
import { houseNameSchema } from './house-protocol.ts'
import { FIELD_LIMITS } from './room.ts'
import {
  DEFAULT_MAP,
  GAME_ID_LENGTH,
  MAX_MESSAGE_LENGTH,
  botSchema,
  fieldSchema,
  gameIdSchema,
  moveSchema,
  roomCodeSchema,
  shapeSchema,
  tokenSchema,
  toldFieldSchema,
  worldMapIdSchema,
} from './protocol.ts'

/**
 * What goes between the app and a world over `/api/worlds` (docs/architecture/server.md, Worlds):
 * JSON, validated on both sides. The server only sends codes; the app has the words.
 */

/** The address of a world: random and unguessable like a game's, so knowing it lets you look. */
export const WORLD_ID_LENGTH = GAME_ID_LENGTH
export const worldIdSchema = gameIdSchema

/** An attack has an id of the same form, which the attacker hands the battle in with. */
export const attackIdSchema = gameIdSchema

/** A country, by its ISO 3166 alpha-3 code (`KOS` for Kosovo); whether it is on the map is the world's to say. */
export const countryCodeSchema = z.string().regex(/^[A-Z]{3}$/)

// The map a world is played on: defined with a room's settings, which name it too (#182).
export { DEFAULT_MAP, worldMapIdSchema }

/**
 * What `POST /api/worlds` asks for: the map, the field, the country to begin in and the shape to
 * play with. Without a map it is Europe, so an app from before maps still makes the worlds it did.
 * A field the engine plays but too small for a world, or a country that isn't on the map, is
 * refused by the world itself, with `bad-world` as well.
 */
export const newWorldSchema = z.object({
  map: worldMapIdSchema.optional(),
  /** An easier world: its hard countries play as medium (`playedLevel`). */
  easier: z.literal(true).optional(),
  field: fieldSchema,
  country: countryCodeSchema,
  shape: shapeSchema,
})
export type NewWorld = z.infer<typeof newWorldSchema>
export type WorldMapId = z.infer<typeof worldMapIdSchema>

/**
 * What a room hands a world it makes for its players (#159): the map (Europe without one), the
 * field and, in seat order, each player's token, name (empty for somebody who typed none, as in a
 * room), shape and the country they begin in. The world refuses fewer than two or more than eight
 * players, two with one shape or one country, with `bad-world`.
 */
export const sharedWorldSchema = z.object({
  map: worldMapIdSchema.optional(),
  easier: z.literal(true).optional(),
  field: fieldSchema,
  players: z.array(
    z.object({
      token: tokenSchema,
      name: z.union([houseNameSchema, z.literal('')]),
      shape: shapeSchema,
      country: countryCodeSchema,
    }),
  ),
})
export type SharedWorld = z.infer<typeof sharedWorldSchema>

/**
 * What `POST /api/worlds/:id/attacks` asks for: the country to attack, and the attacker's helper:
 * the code of one of their squires, `null` for "alone". No `helper` at all is an app from before
 * squires, which gets a battle with no helper on either side.
 */
export const attackRequestSchema = z.object({
  country: countryCodeSchema,
  helper: countryCodeSchema.nullable().optional(),
})

/** What `POST /api/worlds/:id/squires` asks for: the country of the player to name a squire. */
export const squireRequestSchema = z.object({ country: countryCodeSchema })

/**
 * What `POST /api/worlds/:id/attacks/:attack` hands in: the moves of the battle, the attacker's
 * first. The world builds the config itself and replays them with the engine.
 */
export const battleRequestSchema = z.object({
  moves: z.array(moveSchema).max(FIELD_LIMITS.maxSide * FIELD_LIMITS.maxSide),
})

const ownerSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('player'), id: z.string() }),
  z.object({ kind: z.literal('bot'), country: countryCodeSchema }),
])

const worldPlayerSchema = z.object({
  id: z.string(),
  shape: shapeSchema,
  /** Empty in a world played alone. */
  name: z.string(),
  country: countryCodeSchema,
  lives: z.number().int().nonnegative(),
})

const battleResultSchema = z.enum(['attacker', 'defender', 'draw'])

/** Who helped each side of a battle, by country code; a side without a helper has `null`. */
const helpersSchema = z.object({
  attacker: countryCodeSchema.nullable(),
  defender: countryCodeSchema.nullable(),
})

/**
 * A world as anybody with its id sees it: its map, the state of `shared/world/rules.ts` and never a
 * token. `you` is the player whose token came with the request, when it is one of them.
 */
export const worldViewSchema = z.object({
  id: worldIdSchema,
  map: worldMapIdSchema.default(DEFAULT_MAP),
  /** Set for an easier world: its hard countries play as medium (`playedLevel`). */
  easier: z.literal(true).optional(),
  field: toldFieldSchema,
  players: z.array(worldPlayerSchema),
  owners: z.record(countryCodeSchema, ownerSchema),
  battles: z.array(
    z.object({
      country: countryCodeSchema,
      attacker: z.string(),
      defender: ownerSchema,
      result: battleResultSchema,
      /** Null for a battle between players lost by being away, which keeps no game. */
      gameId: gameIdSchema.nullable(),
      at: z.number().int().nonnegative(),
      /** Who helped, when somebody did; a battle from before squires has none. */
      helpers: helpersSchema.optional(),
    }),
  ),
  fights: z.array(
    z.object({
      country: countryCodeSchema,
      attacker: z.string(),
      defender: ownerSchema,
      since: z.number().int().nonnegative(),
      /** Who helps, when somebody does. */
      helpers: helpersSchema.optional(),
    }),
  ),
  /**
   * The countries their players named a squire of their own country, never a bot country's: a bot
   * country's squires are the countries it holds that aren't its own (`squireOf`). Empty without.
   */
  squires: z.array(countryCodeSchema).default([]),
  startedAt: z.number().int().nonnegative(),
  endedAt: z.number().int().nonnegative().nullable(),
  winner: z.string().nullable(),
  you: z.string().optional(),
})
export type WorldView = z.infer<typeof worldViewSchema>

/**
 * What a card of a world in Spellen needs, kept in the archive so that the worlds of a browser are
 * listed without asking any world: its map (Europe for a summary kept before worlds named their
 * map, so the old rows of the archive still read), who plays (each with the country they began in,
 * how many countries they hold and their lives), who holds every country (for the small map), the
 * field, whether the world is going, won or over, and when it began and ended. Never a token.
 */
export const worldSummarySchema = z.object({
  id: worldIdSchema,
  map: worldMapIdSchema.default(DEFAULT_MAP),
  field: toldFieldSchema,
  players: z.array(worldPlayerSchema.extend({ countries: z.number().int().nonnegative() })),
  owners: z.record(countryCodeSchema, ownerSchema),
  status: z.enum(['going', 'won', 'over']),
  startedAt: z.number().int().nonnegative(),
  endedAt: z.number().int().nonnegative().nullable(),
})
export type WorldSummary = z.infer<typeof worldSummarySchema>

/**
 * What `GET /api/worlds` answers: the worlds of the browser whose token came with the request, the
 * one changed last first, each with which player that browser is (`you`) and when it last changed.
 */
export const worldListSchema = z.object({
  worlds: z.array(
    worldSummarySchema.extend({ you: z.string(), changedAt: z.number().int().nonnegative() }),
  ),
})
export type WorldList = z.infer<typeof worldListSchema>
export type ListedWorld = WorldList['worlds'][number]

/** A squire that helps a side: its country, and the level and character it plays with. */
export const helperSchema = botSchema.extend({ country: countryCodeSchema })
export type Helper = z.infer<typeof helperSchema>

/**
 * An attack that may begin: its id, the country, the bot country that defends it, and the shapes
 * of the battle, the attacker's first (the attacker makes the first move). `helpers` says per side
 * who helps, none for a side alone; it is left out when nobody helps. A helper has no shape: it
 * plays its side's, the leader's marks and the helper's taking turns (`config.helpers`).
 */
export const attackSchema = z.object({
  id: attackIdSchema,
  country: countryCodeSchema,
  defender: botSchema.extend({ country: countryCodeSchema }),
  shapes: z.tuple([shapeSchema, shapeSchema]),
  helpers: z
    .object({ attacker: helperSchema.nullable(), defender: helperSchema.nullable() })
    .optional(),
})
export type Attack = z.infer<typeof attackSchema>

/**
 * An attack on a country of a player who is there: the world asks that player to defend it within
 * a minute (`until`, in milliseconds since 1970). `defender` and `attacker` are player ids.
 */
export const challengeSchema = z.object({
  id: attackIdSchema,
  country: countryCodeSchema,
  attacker: z.string(),
  defender: z.string(),
  until: z.number().int().nonnegative(),
})
export type Challenge = z.infer<typeof challengeSchema>

/**
 * What `POST /api/worlds/:id/attacks` answers: an attack to play against a bot in the browser, or,
 * on a country of a player who is there, the challenge that player is sent.
 */
export const attackAnswerSchema = z.union([attackSchema, z.object({ challenge: challengeSchema })])
export type AttackAnswer = z.infer<typeof attackAnswerSchema>

/** What a battle handed in answers: the world as it is now, and where the game is kept. */
export const battleAnswerSchema = z.object({ world: worldViewSchema, gameId: gameIdSchema })
export type BattleAnswer = z.infer<typeof battleAnswerSchema>

/**
 * Why a world refuses a request. `bad-world`: no world can begin like this; `no-world`: there is no
 * world with this id; `not-player`: the token isn't one of its players; `bad-game`: the moves are
 * no finished game of legal moves; `no-battle`: the attack was never begun, was replaced by a newer
 * one or is over; `invalid-message` and `not-joined`: a socket said something that isn't a message,
 * or something before `join`; `no-challenge`: there is no challenge with this id for you to defend
 * (any more). The rest are the rules' `AttackError`.
 */
export const worldErrorSchema = z.enum([
  'no-token',
  'bad-request',
  'invalid-message',
  'not-joined',
  'no-challenge',
  'bad-world',
  'no-world',
  'not-player',
  'bad-game',
  'no-battle',
  'world-over',
  'out',
  'own',
  'not-neighbour',
  'busy',
  'locked',
  /** An attack with a helper that isn't one of the attacker's squires (`AttackError`). */
  'helper',
  /** Naming a squire: a country that isn't the player's, their first, or a squire already (`NameError`). */
  'not-yours',
  'start',
  'already',
])
export type WorldErrorCode = z.infer<typeof worldErrorSchema>

/**
 * What a socket of `GET /api/worlds/:id/ws` says. `join` comes first, with the browser's token: a
 * player's socket makes them there, anybody else's only looks. `defend` answers a challenge to the
 * player of this socket.
 */
export const worldClientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('join'), token: tokenSchema }),
  z.object({ type: z.literal('defend'), challenge: attackIdSchema }),
])
export type WorldClientMessage = z.infer<typeof worldClientMessageSchema>

/**
 * The world as one socket sees it, sent on every change: the world, the players who are there
 * (`there`, ids), and the challenges waiting for an answer. For a player also, when they have one:
 * the attack to play against a bot in the browser (`attack`, also when a challenge went unanswered)
 * and the code of the room of their battle against a player (`room`).
 */
export const worldStateSchema = z.object({
  type: z.literal('state'),
  world: worldViewSchema,
  there: z.array(z.string()),
  challenges: z.array(challengeSchema),
  attack: attackSchema.optional(),
  room: roomCodeSchema.optional(),
})
export type WorldState = z.infer<typeof worldStateSchema>

export const worldServerMessageSchema = z.discriminatedUnion('type', [
  worldStateSchema,
  z.object({ type: z.literal('error'), error: worldErrorSchema }),
])
export type WorldServerMessage = z.infer<typeof worldServerMessageSchema>

/** Reads a message a socket sent: anything too long, not text, not JSON or not valid is null. */
export function parseWorldClientMessage(raw: unknown): WorldClientMessage | null {
  return parseJson(raw, worldClientMessageSchema, MAX_MESSAGE_LENGTH)
}

/** Reads a message from the world, for the app; null when it isn't one. */
export function parseWorldServerMessage(raw: unknown): WorldServerMessage | null {
  return parseJson(raw, worldServerMessageSchema, Number.POSITIVE_INFINITY)
}

function parseJson<T>(raw: unknown, schema: z.ZodType<T>, limit: number): T | null {
  if (typeof raw !== 'string' || raw.length > limit) return null
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return null
  }
  const result = schema.safeParse(json)
  return result.success ? result.data : null
}
