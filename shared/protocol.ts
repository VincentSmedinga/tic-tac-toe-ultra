import { z } from 'zod'
import {
  allowsTools,
  DEFAULT_PLAYERS,
  FIELD_LIMITS,
  maxPlayers,
  PLAYER_LIMITS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  isValidField,
} from './room.ts'
import { BOT_CHARACTERS, BOT_LEVELS, OUTLINE_IDS, TOOLS } from './game/index.ts'
import { HOUSE_CODE_PATTERN } from './house.ts'
import { SHAPE_IDS } from './shapes.ts'
import { MAP_IDS } from './world/maps.ts'
import { WORLD_PLAYERS_LIMIT, isWorldField, worldPlayersMax } from './world/rules.ts'

/** What goes over the WebSocket between a player and a room: JSON, validated on both sides. */

export const MAX_MESSAGE_LENGTH = 1024
export const MAX_NAME_LENGTH = 20

export const roomCodeSchema = z
  .string()
  .regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH.toString()}}$`))

/** Who a browser is, kept in its localStorage: how a room knows a player who comes back. */
export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/)

/** Optional; no control characters; spaces around it and an empty name count as no name. */
const nameSchema = z
  .string()
  .trim()
  .max(MAX_NAME_LENGTH)
  .regex(/^[^\p{C}]*$/u)
  .transform((name) => (name === '' ? undefined : name))
  .optional()

export const shapeSchema = z.enum(SHAPE_IDS)

/** How a bot plays: the level and character of the engine's computer player. */
export const botSchema = z.object({ level: z.enum(BOT_LEVELS), character: z.enum(BOT_CHARACTERS) })

/** A seat of a room, `X`, `O`, `3` … `12` (`seatId` in shared/room.ts). */
export const seatIdSchema = z.string().regex(/^(?:X|O|[3-9]|1[0-2])$/)

/** A guest of a room, who watches: `g1`, `g2`, … in the order they came in (`guestId` in shared/room.ts). */
export const guestIdSchema = z.string().regex(/^g[1-9]\d{0,5}$/)

/**
 * The name of a field that is not a rectangle. A name this version doesn't know makes the whole
 * message or game unreadable, which is better than reading it as a rectangle.
 */
export const outlineSchema = z.enum(OUTLINE_IDS)

const fieldShape = z.object({
  width: z.number().int().min(FIELD_LIMITS.minSide).max(FIELD_LIMITS.maxSide),
  height: z.number().int().min(FIELD_LIMITS.minSide).max(FIELD_LIMITS.maxSide),
  winLength: z.number().int().min(FIELD_LIMITS.minWin).max(FIELD_LIMITS.maxWin),
  outline: outlineSchema.optional(),
})

const FIELD_MESSAGE =
  'odd sides, and a row of 3 to 9 that fits on the field, or an outline as it is'

/** A field somebody asks for: for a new room, or with an invitation in a house. */
export const fieldSchema = fieldShape.refine(isValidField, { error: FIELD_MESSAGE })

/**
 * The map a world is played on, by its id in `shared/world/maps.ts`. A world, a request, a summary,
 * a room or an invitation from before worlds named their map names none, and is Europe
 * (`DEFAULT_MAP`).
 */
export const worldMapIdSchema = z.enum(MAP_IDS)
export const DEFAULT_MAP = 'europe' satisfies z.infer<typeof worldMapIdSchema>

/**
 * What whoever makes a room asks for: the field, and how many people may play (two by default), no
 * more than the field takes (`maxPlayers`).
 */
export const roomSettingsSchema = fieldShape
  .extend({
    /** Up to what a world takes (`worldPlayersMax`); an ordinary room is held to `PLAYER_LIMITS.max` below. */
    players: z.number().int().min(PLAYER_LIMITS.min).max(WORLD_PLAYERS_LIMIT).optional(),
    /** A room never has a team: a request that names helpers is refused, not read without them. */
    helpers: z.never().optional(),
    /**
     * The room is for a world its people play together (docs/architecture/server.md, A room for a
     * world): a field a world takes, and no more players than a world has.
     */
    world: z.literal(true).optional(),
    /** The map of that world (#182); Europe without one, so an app from before still makes the worlds it did. */
    map: worldMapIdSchema.optional(),
    /** The world is an easier one: its hard countries play as medium (`playedLevel`); only for a world. */
    easier: z.literal(true).optional(),
    /** The game is played with the eraser and the bomb: only where `allowsTools`, never a world. */
    tools: z.literal(true).optional(),
  })
  .refine(isValidField, { error: FIELD_MESSAGE })
  .refine(({ world, map }) => map === undefined || world === true, {
    error: 'a map only for a world',
  })
  .refine(({ world, easier }) => easier === undefined || world === true, {
    error: 'easier only for a world',
  })
  .refine(
    ({ players, world, map: _map, easier: _easier, tools: _tools, ...field }) =>
      world === true || (players ?? DEFAULT_PLAYERS) <= maxPlayers(field),
    { error: 'no more players than the field takes' },
  )
  .refine(
    ({ players, world, map, easier: _easier, tools: _tools, ...field }) =>
      world !== true ||
      (isWorldField(field) && (players ?? DEFAULT_PLAYERS) <= worldPlayersMax(map)),
    {
      error:
        'a world takes a field of more than 36 cells and at most as many players as its map (eight, sixteen on Eurasia)',
    },
  )
  .refine(
    ({ tools, world, players: _players, map: _map, easier: _easier, ...field }) =>
      tools !== true || (world !== true && allowsTools(field)),
    { error: 'tools only on a field of more than 36 cells, and never for a world' },
  )

/** A country of the world, by its ISO 3166 alpha-3 code; whether it is on the map is the room's to say. */
const countrySchema = z.string().regex(/^[A-Z]{3}$/)

export const clientMessageSchema = z.discriminatedUnion('type', [
  /** `shape` is the one this browser used last: taken when it is free and none is chosen yet. */
  z.object({
    type: z.literal('join'),
    token: tokenSchema,
    name: nameSchema,
    shape: shapeSchema.optional(),
    /**
     * This app can play with the eraser and the bomb. Without it a room with tools refuses it
     * (`app-too-old`), since it would read a tool move as a mark.
     */
    tools: z.literal(true).optional(),
  }),
  /** Chooses a shape, or another one, until the game has started. */
  z.object({ type: z.literal('choose'), shape: shapeSchema }),
  /**
   * In a room for a world: the country to begin in, or another one, until the world has started.
   */
  z.object({ type: z.literal('choose-country'), country: countrySchema }),
  /**
   * Starts the game with the people who are there: only for the one who made the room. In a room
   * for a world it makes the world, once everybody has a shape and a country.
   */
  z.object({ type: z.literal('start') }),
  z.object({
    type: z.literal('move'),
    x: z.number().int().min(0).max(99),
    y: z.number().int().min(0).max(99),
    /** A tool used at this cell instead of a mark, in a game with tools. */
    kind: z.enum(TOOLS).optional(),
  }),
  z.object({ type: z.literal('rematch') }),
  /** Leaves the evening for good: only once the round is over. */
  z.object({ type: z.literal('leave') }),
  /**
   * Puts a bot on a free seat, before the game starts: only for the one who made the room. The
   * room gives it the level and character of the last bot and the first free shape.
   */
  z.object({ type: z.literal('add-bot'), seat: seatIdSchema }),
  /** Another level, character or shape for the bot on this seat, before the game starts. */
  z.object({
    type: z.literal('change-bot'),
    seat: seatIdSchema,
    level: botSchema.shape.level.optional(),
    character: botSchema.shape.character.optional(),
    shape: shapeSchema.optional(),
  }),
  /** Takes the bot off this seat, before the game starts. */
  z.object({ type: z.literal('remove-bot'), seat: seatIdSchema }),
  /**
   * In a room made by a house: the one who made the room invites a guest (by its id in the state)
   * to play from the next round on. The guest has a minute to answer.
   */
  z.object({ type: z.literal('invite-guest'), guest: guestIdSchema }),
  /** A guest answers the invitation to play from the next round: yes ("Speel mee") or no. */
  z.object({ type: z.literal('answer'), yes: z.boolean() }),
])
export type ClientMessage = z.infer<typeof clientMessageSchema>

/** What went wrong with a message; the first ones are about the room and the shapes, the rest about the move. */
export const errorCodeSchema = z.enum([
  'invalid-message',
  'not-joined',
  'room-full',
  'left',
  'room-over',
  'waiting-for-opponent',
  'room-damaged',
  'shape-needed',
  'shape-taken',
  'shape-locked',
  'game-started',
  'not-host',
  'not-enough-players',
  /** In a room for a world: somebody else begins in that country. */
  'country-taken',
  /** In a room for a world: that country borders the country of another player. */
  'country-near',
  /** In a room for a world: somebody has no country yet, so the world can't start. */
  'country-needed',
  /** In a room for a world: the world couldn't be made; starting can be tried again. */
  'world-failed',
  /** A bot was asked for on a seat that somebody has just taken. */
  'seat-taken',
  /** A room holds at most `MAX_BOTS` bots. */
  'too-many-bots',
  /** The guest to invite is not in the room (any more). */
  'no-guest',
  /** An answer from a guest who has no invitation to play (any more). */
  'no-invitation',
  'game-over',
  'game-not-over',
  'not-your-turn',
  'out-of-bounds',
  'cell-taken',
  'no-tools',
  'tool-used',
  'bad-target',
  /** A room with tools, and the app didn't say in `join` that it can play with them. */
  'app-too-old',
])
export type ErrorCode = z.infer<typeof errorCodeSchema>

export const configSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  winLength: z.number().int().min(2),
  players: z.array(z.string()).min(2),
  outline: outlineSchema.optional(),
  /** The sides that have a helper (docs/architecture/game-engine.md); a room never has one. */
  helpers: z.array(z.string()).readonly().optional(),
  /** The game is played with the eraser and the bomb. */
  tools: z.literal(true).optional(),
})
export const moveSchema = z.object({
  player: z.string(),
  x: z.number().int(),
  y: z.number().int(),
  /** True for a move of the side's helper; a move of the leader has no flag. */
  helper: z.literal(true).optional(),
  /** A tool used at this cell instead of a mark. */
  kind: z.enum(TOOLS).optional(),
})

/**
 * A field as the server tells it. The app takes any field a game could be played on and leaves the
 * limits to the server (`fieldSchema`), so an app that was left open while the limits changed can
 * still read the room it is in.
 */
export const toldFieldSchema = configSchema.omit({ players: true, helpers: true })

/** The address of a stored game: random and unguessable, so knowing it is the right to see it. */
export const GAME_ID_LENGTH = 16
export const gameIdSchema = z
  .string()
  .regex(new RegExp(`^[A-Za-z0-9_-]{${GAME_ID_LENGTH.toString()}}$`))

/**
 * A player of a kept game: a person (with the name they typed, if any) or a bot. The bot of a
 * world's battle also has the country it played for (`country`, its ISO 3166 alpha-3 code).
 */
export const storedPlayerSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  ai: botSchema.optional(),
  country: countrySchema.optional(),
  /**
   * The squire that helped this side of a world's battle: its country and its bot. A game kept
   * before squires, or without a helper, has none.
   */
  helper: z.object({ country: countrySchema, ai: botSchema }).optional(),
})
export type StoredPlayer = z.infer<typeof storedPlayerSchema>

/**
 * A finished game as it is kept: its config plus its moves (the engine replays them), who sat
 * where, when it ended and how. Never holds a token: who played is only known to the server.
 */
export const storedGameSchema = z.object({
  id: gameIdSchema,
  /** When the last move was played, in milliseconds since 1970. */
  finishedAt: z.number().int().nonnegative(),
  /**
   * When the first move was played, in milliseconds since 1970: with `finishedAt` it says how long
   * the game took. Games kept before this have none, and are left out of what is about duration.
   */
  startedAt: z.number().int().nonnegative().optional(),
  config: configSchema,
  moves: z.array(moveSchema),
  /**
   * Everyone who sat at the game, by player id, with the name they typed if any. A bot has `ai`
   * and no name: the app calls it "Bot 2" from the order of the players. Games kept before bots
   * have none.
   */
  players: z.array(storedPlayerSchema),
  result: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('won'), winner: z.string() }),
    z.object({ kind: z.literal('draw') }),
  ]),
  /**
   * The world this game was a battle of, so that its page can link to it. It is kept next to the
   * game and added when one game is asked for; a game of no world has none.
   */
  worldId: gameIdSchema.optional(),
})
export type StoredGame = z.infer<typeof storedGameSchema>

/** What a list of games shows of one game: who, how it ended and when, without the moves. */
export const gameSummarySchema = storedGameSchema
  .pick({ id: true, finishedAt: true, players: true, result: true })
  .extend({
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    outline: outlineSchema.optional(),
    moves: z.number().int().min(0),
  })
export type GameSummary = z.infer<typeof gameSummarySchema>

/** Where the next page of a list starts: the time and the id of the last game of the page before. */
export const gamesCursorSchema = z
  .string()
  .regex(new RegExp(`^\\d{1,15}\\.[A-Za-z0-9_-]{${GAME_ID_LENGTH.toString()}}$`))

/** One page of the games a browser played, newest first; `next` is there when there are more. */
export const gamesPageSchema = z.object({
  games: z.array(gameSummarySchema),
  next: gamesCursorSchema.optional(),
})
export type GamesPage = z.infer<typeof gamesPageSchema>

export const GAMES_PAGE_SIZE = 20
export const MAX_GAMES_PAGE_SIZE = 50

/**
 * What `GET /api/stats` answers: the numbers of all finished games together, worked out from the
 * archive. It holds no names, no tokens and no moves of a single game: only counts, and the shapes.
 * Anything about how long a game took leaves out the games kept before they had a start time.
 */
const countSchema = z.number().int().min(0)
const spreadSchema = z.object({
  /** How many games the numbers are from. */
  games: countSchema,
  average: z.number().min(0),
  median: z.number().min(0),
  shortest: z.number().min(0),
  longest: z.number().min(0),
})
const outcomesSchema = z.object({ won: countSchema, drawn: countSchema })
const starterSchema = z.object({ won: countSchema, lost: countSchema, drawn: countSchema })

export const statsSchema = z.object({
  games: countSchema,
  won: countSchema,
  drawn: countSchema,
  /** The last twelve weeks, oldest first, empty weeks included; `start` is a Monday, as YYYY-MM-DD. */
  weeks: z.array(outcomesSchema.extend({ start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })),
  /** Milliseconds from the first move to the last. */
  duration: spreadSchema.nullable(),
  /** Moves per game. */
  moves: spreadSchema.nullable(),
  /** Every shape that was played, the most played first. */
  shapes: z.array(outcomesSchema.extend({ shape: shapeSchema, games: countSchema })),
  /** The player who made the first move, over all games: did starting win? */
  starter: starterSchema,
  /**
   * The kinds of game that were played (field with its outline, row and number of players), the most
   * played first.
   */
  kinds: z.array(
    z.object({
      width: z.number().int().positive(),
      height: z.number().int().positive(),
      winLength: z.number().int().min(2),
      outline: outlineSchema.optional(),
      players: z.number().int().min(2),
      games: countSchema,
      won: countSchema,
      drawn: countSchema,
      starter: starterSchema,
      averageMoves: z.number().min(0),
      /**
       * How often each cell was played first, row by row (`width` × `height` numbers, also for an
       * outline, where the cells it leaves out stay 0).
       */
      firstMoves: z.array(countSchema),
      /** In how many won games each cell was part of a winning line, row by row. */
      winningCells: z.array(countSchema),
    }),
  ),
  /**
   * The rooms, from the time rooms were counted: how many were made, in how many a round was
   * finished, in how many there was a rematch, and how many rounds the rooms had.
   */
  rooms: z.object({
    made: countSchema,
    played: countSchema,
    rematches: countSchema,
    averageRounds: z.number().min(0),
    mostRounds: countSchema,
    /** Rooms with 1, 2, 3 and 4 rounds, and with 5 or more. */
    rounds: z.array(countSchema).length(5),
  }),
  /** Games finished on each day of the week (Monday first) and each hour of the day, Dutch time. */
  weekdays: z.array(countSchema).length(7),
  hours: z.array(countSchema).length(24),
  fun: z.object({
    /** The quickest win, by the clock. */
    fastestWin: z
      .object({ shape: shapeSchema, milliseconds: countSchema, moves: countSchema })
      .nullable(),
    /** The game with the most moves. */
    longestGame: z
      .object({
        moves: countSchema,
        width: countSchema,
        height: countSchema,
        outline: outlineSchema.optional(),
      })
      .nullable(),
    /** The most games won in a row by one shape, counting only the games that shape played. */
    longestRun: z.object({ shape: shapeSchema, wins: countSchema }).nullable(),
    /** The two shapes that sat at the same game most often. */
    favouritePair: z
      .object({ shapes: z.tuple([shapeSchema, shapeSchema]), games: countSchema })
      .nullable(),
  }),
})
export type Stats = z.infer<typeof statsSchema>

/**
 * What `GET /api/stats/mine` answers: the games of one browser, counted. Only for that browser (its
 * token is in the header), so it is never kept by a cache that others use.
 */
export const ownStatsSchema = z.object({
  games: countSchema,
  won: countSchema,
  lost: countSchema,
  drawn: countSchema,
  /** Games of which it isn't known any more which player this browser was: not a win or a loss. */
  unknown: countSchema,
  /** The shape this browser played most, with how many games. */
  favourite: z.object({ shape: shapeSchema, games: countSchema }).nullable(),
})
export type OwnStats = z.infer<typeof ownStatsSchema>

/**
 * The whole room as one player sees it, sent again after every change. A game is its config plus
 * its moves (see shared/game/): the receiver rebuilds the game with `replayGame`, so there is no
 * second description of a game to keep in step.
 */
export const stateMessageSchema = z.object({
  type: z.literal('state'),
  code: roomCodeSchema,
  /** The seat of the one who receives this. */
  you: z.string(),
  /** The field of this room, from the moment it is made: how big, and how many in a row win. */
  field: toldFieldSchema,
  /** How many seats the room has, taken or not: the first one is the one who may start the game. */
  seats: z.number().int().min(PLAYER_LIMITS.min).max(WORLD_PLAYERS_LIMIT),
  /** Which round of the evening this is; the starting player alternates with it. */
  round: z.number().int().min(0),
  /** The room plays with the eraser and the bomb, also before its game starts. */
  tools: z.literal(true).optional(),
  /**
   * Who has a seat, in seat order, and whether they are connected right now. A seat that isn't
   * taken is not in the list: the seats missing from `X`, `O`, `3` … up to `seats` are free.
   */
  players: z.array(
    z.object({
      /** The seat, `X` or `O`: not the shape. */
      id: z.string(),
      /** This seat is a bot, which plays like this: it has a shape, no name, and is always there. */
      ai: botSchema.optional(),
      name: z.string().optional(),
      /** The shape this player has chosen, if they have. */
      shape: shapeSchema.optional(),
      connected: z.boolean(),
      /** This person left the evening for good: they are not in the rounds that follow. */
      left: z.boolean().optional(),
    }),
  ),
  /**
   * The game of this round: there from the moment every seat has a shape, and its players are the
   * shapes. Without it the room is still waiting for players or for their choice.
   */
  config: configSchema.optional(),
  moves: z.array(moveSchema),
  /** The id of the stored game once this round is over, so that it can be watched again. */
  gameId: gameIdSchema.optional(),
  /** The house this room was made from: "Stoppen" goes back to it. */
  house: z.string().regex(HOUSE_CODE_PATTERN).optional(),
  /**
   * In a room for a world, before and after its start: the map it is played on (Europe from a
   * room made before rooms named their map), the country each seat begins in (a seat that hasn't
   * chosen is not in it), and the id of the world once the room has made it, which is where
   * everybody goes.
   */
  lobby: z
    .object({
      map: worldMapIdSchema.default(DEFAULT_MAP),
      /** An easier world (`playedLevel`); absent for a room that didn't ask for one. */
      easier: z.literal(true).optional(),
      countries: z.record(z.string(), countrySchema),
      world: gameIdSchema.optional(),
    })
    .optional(),
  /** The world this room was made by, for one battle between two of its players: no rematch. */
  world: gameIdSchema.optional(),
  /** The seat that lost this world's battle by being away for a minute: the battle is over. */
  lost: z.string().optional(),
  /**
   * In a room made by a house: who watches, in the order they came in. A guest sees the room as
   * everybody does, with `you` its own id here, and can't play; `invited` is a guest the one who made
   * the room has invited to play from the next round, who hasn't answered yet.
   */
  guests: z
    .array(
      z.object({
        id: guestIdSchema,
        name: z.string().optional(),
        shape: shapeSchema.optional(),
        invited: z.literal(true).optional(),
      }),
    )
    .optional(),
})
export type StateMessage = z.infer<typeof stateMessageSchema>

export const serverMessageSchema = z.discriminatedUnion('type', [
  stateMessageSchema,
  z.object({ type: z.literal('error'), error: errorCodeSchema }),
])
export type ServerMessage = z.infer<typeof serverMessageSchema>

/** Reads a message a player sent: anything too long, not text, not JSON or not valid is refused. */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== 'string' || raw.length > MAX_MESSAGE_LENGTH) return null
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return null
  }
  const result = clientMessageSchema.safeParse(json)
  return result.success ? result.data : null
}

/** Reads a message from the server, for the client; null when it isn't one. */
export function parseServerMessage(raw: unknown): ServerMessage | null {
  if (typeof raw !== 'string') return null
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return null
  }
  const result = serverMessageSchema.safeParse(json)
  return result.success ? result.data : null
}
