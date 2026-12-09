import { z } from 'zod'
import { FIELD_LIMITS } from './room.ts'
import {
  GAME_ID_LENGTH,
  botSchema,
  fieldSchema,
  gameIdSchema,
  moveSchema,
  shapeSchema,
  toldFieldSchema,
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

/**
 * What `POST /api/worlds` asks for: the field, the country to begin in and the shape to play with.
 * A field the engine plays but too small for a world, or a country that isn't on the map, is
 * refused by the world itself, with `bad-world` as well.
 */
export const newWorldSchema = z.object({
  field: fieldSchema,
  country: countryCodeSchema,
  shape: shapeSchema,
})
export type NewWorld = z.infer<typeof newWorldSchema>

/** What `POST /api/worlds/:id/attacks` asks for: the country to attack. */
export const attackRequestSchema = z.object({ country: countryCodeSchema })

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

/**
 * A world as anybody with its id sees it: the state of `shared/world/rules.ts` and never a token.
 * `you` is the player whose token came with the request, when it is one of them.
 */
export const worldViewSchema = z.object({
  id: worldIdSchema,
  field: toldFieldSchema,
  players: z.array(worldPlayerSchema),
  owners: z.record(countryCodeSchema, ownerSchema),
  battles: z.array(
    z.object({
      country: countryCodeSchema,
      attacker: z.string(),
      defender: ownerSchema,
      result: battleResultSchema,
      gameId: gameIdSchema,
      at: z.number().int().nonnegative(),
    }),
  ),
  fights: z.array(
    z.object({
      country: countryCodeSchema,
      attacker: z.string(),
      defender: ownerSchema,
      since: z.number().int().nonnegative(),
    }),
  ),
  startedAt: z.number().int().nonnegative(),
  endedAt: z.number().int().nonnegative().nullable(),
  winner: z.string().nullable(),
  you: z.string().optional(),
})
export type WorldView = z.infer<typeof worldViewSchema>

/**
 * An attack that may begin: its id, the country, the bot country that defends it, and the shapes
 * of the battle, the attacker's first (the attacker makes the first move).
 */
export const attackSchema = z.object({
  id: attackIdSchema,
  country: countryCodeSchema,
  defender: botSchema.extend({ country: countryCodeSchema }),
  shapes: z.tuple([shapeSchema, shapeSchema]),
})
export type Attack = z.infer<typeof attackSchema>

/** What a battle handed in answers: the world as it is now, and where the game is kept. */
export const battleAnswerSchema = z.object({ world: worldViewSchema, gameId: gameIdSchema })
export type BattleAnswer = z.infer<typeof battleAnswerSchema>

/**
 * Why a world refuses a request. `bad-world`: no world can begin like this; `no-world`: there is no
 * world with this id; `not-player`: the token isn't one of its players; `bad-game`: the moves are
 * no finished game of legal moves; `no-battle`: the attack was never begun, was replaced by a newer
 * one or is over. The rest are the rules' `AttackError`.
 */
export const worldErrorSchema = z.enum([
  'no-token',
  'bad-request',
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
])
export type WorldErrorCode = z.infer<typeof worldErrorSchema>
