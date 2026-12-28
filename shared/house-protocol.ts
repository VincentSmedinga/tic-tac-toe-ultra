import { z } from 'zod'
import { ANSWERS, HOUSE_CODE_PATTERN, MEMBER_STATUSES } from './house.ts'
import { MAX_BOTS } from './bots.ts'
import {
  MAX_MESSAGE_LENGTH,
  MAX_NAME_LENGTH,
  botSchema,
  DEFAULT_MAP,
  fieldSchema,
  gameIdSchema,
  gameSummarySchema,
  roomCodeSchema,
  shapeSchema,
  toldFieldSchema,
  tokenSchema,
  worldMapIdSchema,
} from './protocol.ts'
import { allowsTools, maxPlayers } from './room.ts'
import { WORLD_PLAYERS_LIMIT, isWorldField, worldPlayersMax } from './world/rules.ts'

/** What goes over the WebSocket between a person and a house: JSON, validated on both sides. */

export const houseCodeSchema = z.string().regex(HOUSE_CODE_PATTERN)

/** A name is required in a house: no control characters, and spaces around it don't count. */
export const houseNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_NAME_LENGTH)
  .regex(/^[^\p{C}]*$/u)

/** A bot in an invitation of a house: how it plays and its shape, which nobody in the house has. */
export const houseBotSchema = botSchema.extend({ shape: shapeSchema })
export type HouseBot = z.infer<typeof houseBotSchema>

export const houseClientMessageSchema = z.discriminatedUnion('type', [
  /**
   * Comes in with a name, and the shape this browser had last time, which the house gives when
   * nobody else in it has it. Sent again on the same socket, it changes the name.
   */
  z.object({
    type: z.literal('join'),
    token: tokenSchema,
    name: houseNameSchema,
    shape: shapeSchema.optional(),
  }),
  /** Chooses a shape, or another one; refused when somebody else in the house has it. */
  z.object({ type: z.literal('choose'), shape: shapeSchema }),
  /**
   * Invites these people (their ids in the state) to a game on this field. The one who invites
   * plays too, so a room holds at most one fewer than its limit of others, and the field at most
   * one fewer than it takes (`maxPlayers`). With `world` they play a world together (the room
   * opens in the world's lobby): the field must be one a world is played on (`isWorldField`) and
   * at most `worldPlayersMax(map)` play, the one who invites counted; the countries are the bots.
   * `map` is the map of that world (#182), Europe without one, and only with `world`.
   * `bots` play along in one game (#139): at most `MAX_BOTS`, each with a shape of its own, and
   * counted with the people against what the room and the field take. Never without a person.
   * With `tools` the game is played with the eraser and the bomb: only where `allowsTools`, and
   * never with `world`.
   */
  z
    .object({
      type: z.literal('invite'),
      people: z
        .array(z.string().min(1).max(64))
        .min(1)
        .max(WORLD_PLAYERS_LIMIT - 1)
        .refine((ids) => new Set(ids).size === ids.length, { error: 'everybody once' }),
      field: fieldSchema,
      world: z.literal(true).optional(),
      map: worldMapIdSchema.optional(),
      /** An easier world (`playedLevel`); only with `world`. */
      easier: z.literal(true).optional(),
      bots: z
        .array(houseBotSchema)
        .min(1)
        .max(MAX_BOTS)
        .refine((bots) => new Set(bots.map(({ shape }) => shape)).size === bots.length, {
          error: 'a shape for every bot',
        })
        .optional(),
      tools: z.literal(true).optional(),
    })
    .refine(({ tools, world }) => tools === undefined || world === undefined, {
      error: 'no tools in a world',
    })
    .refine(({ tools, field }) => tools === undefined || allowsTools(field), {
      error: 'tools only on a field of more than 36 cells',
    })
    .refine(
      ({ world, people, bots = [], field }) =>
        world !== undefined || people.length + bots.length + 1 <= maxPlayers(field),
      { error: 'no more players than the field takes' },
    )
    .refine(({ world, map }) => world !== undefined || map === undefined, {
      error: 'a map only for a world',
    })
    .refine(({ world, easier }) => world !== undefined || easier === undefined, {
      error: 'easier only for a world',
    })
    .refine(({ world, bots }) => world === undefined || bots === undefined, {
      error: 'no bots in a world: the countries are the bots',
    })
    .refine(({ world, field }) => world === undefined || isWorldField(field), {
      error: 'a world is played on a field of more than 36 cells',
    })
    .refine(
      ({ world, map, people }) => world === undefined || people.length + 1 <= worldPlayersMax(map),
      { error: 'no more players than its map takes' },
    ),
  /** Answers the invitation this person has: yes ("Speel mee") or no ("Nee, dank je"). */
  z.object({ type: z.literal('answer'), yes: z.boolean() }),
  /**
   * Takes somebody else out of the house, by their id in the state. Only somebody free can be
   * removed, and may come in again.
   */
  z.object({ type: z.literal('remove'), id: z.string().min(1).max(64) }),
])
export type HouseClientMessage = z.infer<typeof houseClientMessageSchema>

export const houseErrorCodeSchema = z.enum([
  'invalid-message',
  'not-joined',
  'house-full',
  'shape-taken',
  /**
   * Somebody to invite or to remove, or the one who invites, is invited, inviting or playing
   * already; also the answer to somebody who removes themselves.
   */
  'not-free',
  /** Somebody to invite, or the one who invites, has no shape yet. */
  'shape-needed',
  /** An answer from somebody who has no invitation (any more). */
  'no-invitation',
  /** Too few said yes: the invitation is off. Told to the one who invited and those who said yes. */
  'invitation-off',
  /** The room for the game could not be made. */
  'no-room',
])
export type HouseErrorCode = z.infer<typeof houseErrorCodeSchema>

/** The whole house as one person sees it, sent again after every change. */
export const houseStateSchema = z.object({
  type: z.literal('state'),
  code: houseCodeSchema,
  /** The id of the one who receives this, among `members`. */
  you: z.string(),
  /** Who has the house open now, in the order they came in. */
  members: z.array(
    z.object({
      id: z.string(),
      name: houseNameSchema,
      /** 2, 3, … for the second and third with this name: shown after it, "Anna (2)". */
      number: z.number().int().min(2).optional(),
      shape: shapeSchema.optional(),
      status: z.enum(MEMBER_STATUSES),
    }),
  ),
  /**
   * The invitation the one who receives this is part of: as the one who invites, or invited and
   * not (yet) said no. `people` are the invited, with how each has answered.
   */
  invitation: z
    .object({
      from: z.string(),
      field: toldFieldSchema,
      /** A world its people play together, not one game: the room opens in the world's lobby. */
      world: z.literal(true).optional(),
      /** The map of that world; Europe from a house that kept the invitation before maps (#182). */
      map: worldMapIdSchema.optional(),
      /** The world is an easier one (`playedLevel`). */
      easier: z.literal(true).optional(),
      people: z.array(z.object({ id: z.string(), answer: z.enum(ANSWERS) })),
      /** The game is played with the eraser and the bomb. */
      tools: z.literal(true).optional(),
      /** How many bots play along: the invitation says it, in words. */
      bots: z.number().int().min(1).max(MAX_BOTS).optional(),
    })
    .optional(),
  /** The room of the round the one who receives this is playing, made by the house. */
  room: roomCodeSchema.optional(),
  /**
   * The games being played in rooms of the house, the newest first: the room (where a guest goes
   * to watch), its field, and who plays this round and who watches, by their ids in `members`, and
   * the shapes of the bots that play along, in seat order ("Bot", or "Bot 1", "Bot 2" …).
   */
  games: z
    .array(
      z.object({
        room: roomCodeSchema,
        field: toldFieldSchema,
        players: z.array(z.string()),
        guests: z.array(z.string()),
        bots: z.array(shapeSchema).max(MAX_BOTS).optional(),
      }),
    )
    .optional(),
  /**
   * The shapes of the bots of the games that are between two rounds, one list per game, the newest
   * first, in seat order: the house still holds them, so nobody can take one. Left out when none.
   */
  between: z.array(z.array(shapeSchema).min(1).max(MAX_BOTS)).optional(),
  /**
   * The worlds people of the house started together (#160), the newest first, at most
   * `WORLDS_SHOWN`: each with its id (the link to it), its map (Europe for one started before
   * worlds named their map), its field and who plays it, as they were called in the house. How a world goes is asked of the world (`GET /api/worlds/:id`).
   */
  worlds: z
    .array(
      z.object({
        /** A world's id is a game id (`worldIdSchema`), not imported to keep the modules apart. */
        id: gameIdSchema,
        map: worldMapIdSchema.default(DEFAULT_MAP),
        field: toldFieldSchema,
        players: z.array(
          z.object({
            name: houseNameSchema,
            /** As in `members`, while the person is in the house's list. */
            number: z.number().int().min(2).optional(),
            shape: shapeSchema,
          }),
        ),
      }),
    )
    .optional(),
  /**
   * How many games of the house's rooms the archive has: when it grows, the app asks for the played
   * games again (`GET /api/houses/:code/games`).
   */
  played: z.number().int().min(0).optional(),
})
export type HouseState = z.infer<typeof houseStateSchema>
export type HouseMember = HouseState['members'][number]

/** What `GET /api/houses/:code/games` answers: the newest games played in the house's rooms. */
export const houseGamesSchema = z.object({ games: z.array(gameSummarySchema) })
export type HouseGames = z.infer<typeof houseGamesSchema>

export const houseServerMessageSchema = z.discriminatedUnion('type', [
  houseStateSchema,
  z.object({ type: z.literal('error'), error: houseErrorCodeSchema }),
])
export type HouseServerMessage = z.infer<typeof houseServerMessageSchema>

function parse<T>(raw: unknown, schema: z.ZodType<T>, limit: number): T | null {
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

/** Reads a message a person sent: anything too long, not text, not JSON or not valid is refused. */
export function parseHouseClientMessage(raw: unknown): HouseClientMessage | null {
  return parse(raw, houseClientMessageSchema, MAX_MESSAGE_LENGTH)
}

/** Reads a message from the house, for the app; null when it isn't one. */
export function parseHouseServerMessage(raw: unknown): HouseServerMessage | null {
  return parse(raw, houseServerMessageSchema, Number.POSITIVE_INFINITY)
}
