import { describe, expect, it } from 'vitest'
import {
  configSchema,
  MAX_MESSAGE_LENGTH,
  moveSchema,
  MAX_NAME_LENGTH,
  parseClientMessage,
  parseServerMessage,
  fieldSchema,
  roomSettingsSchema,
  roomCodeSchema,
  storedGameSchema,
  toldFieldSchema,
} from './protocol.ts'
import { OUTLINE_FIELDS } from './room.ts'

const token = 'abcdefghijklmnop'
const parse = (message: unknown) => parseClientMessage(JSON.stringify(message))

describe('a message from a player', () => {
  it('can be a join, with or without a name', () => {
    expect(parse({ type: 'join', token })).toEqual({ type: 'join', token })
    expect(parse({ type: 'join', token, name: 'Anna' })).toEqual({
      type: 'join',
      token,
      name: 'Anna',
    })
  })

  it('can choose a country, by its three capitals', () => {
    expect(parse({ type: 'choose-country', country: 'NLD' })).toEqual({
      type: 'choose-country',
      country: 'NLD',
    })
    expect(parse({ type: 'choose-country', country: 'nld' })).toBeNull()
    expect(parse({ type: 'choose-country' })).toBeNull()
  })

  it('can choose a shape, and join with one', () => {
    expect(parse({ type: 'choose', shape: 'heart' })).toEqual({ type: 'choose', shape: 'heart' })
    expect(parse({ type: 'join', token, shape: 'star' })).toEqual({
      type: 'join',
      token,
      shape: 'star',
    })
  })

  it('refuses a shape that does not exist, or none at all', () => {
    expect(parse({ type: 'choose', shape: 'banana' })).toBeNull()
    expect(parse({ type: 'choose' })).toBeNull()
    expect(parse({ type: 'join', token, shape: 'X' })).toBeNull()
  })

  it('gets the spaces around its name taken off, and an empty name counts as none', () => {
    expect(parse({ type: 'join', token, name: '  Anna  ' })).toMatchObject({ name: 'Anna' })
    expect(parse({ type: 'join', token, name: '   ' })).toEqual({ type: 'join', token })
  })

  it('refuses a name that is too long, or has a control character in it', () => {
    expect(parse({ type: 'join', token, name: 'a'.repeat(MAX_NAME_LENGTH + 1) })).toBeNull()
    expect(parse({ type: 'join', token, name: 'a'.repeat(MAX_NAME_LENGTH) })).not.toBeNull()
    expect(parse({ type: 'join', token, name: 'An\nna' })).toBeNull()
    expect(parse({ type: 'join', token, name: 'Anna \u{1F600}' })).not.toBeNull()
  })

  it('refuses a token that is too short, too long or has odd characters', () => {
    expect(parse({ type: 'join', token: 'short' })).toBeNull()
    expect(parse({ type: 'join', token: 'a'.repeat(65) })).toBeNull()
    expect(parse({ type: 'join', token: 'abcdefghijklmno!' })).toBeNull()
  })

  it('can be a move on a whole-number cell', () => {
    expect(parse({ type: 'move', x: 2, y: 0 })).toEqual({ type: 'move', x: 2, y: 0 })
  })

  it.each([
    { type: 'move', x: -1, y: 0 },
    { type: 'move', x: 1.5, y: 0 },
    { type: 'move', x: 100, y: 0 },
    { type: 'move', x: '1', y: 0 },
    { type: 'move', y: 0 },
  ])('refuses the move %j', (message) => {
    expect(parse(message)).toBeNull()
  })

  it('can be a rematch', () => {
    expect(parse({ type: 'rematch' })).toEqual({ type: 'rematch' })
  })

  it('can add, change and take off a bot on a seat the room could have', () => {
    expect(parse({ type: 'add-bot', seat: '3' })).toEqual({ type: 'add-bot', seat: '3' })
    expect(parse({ type: 'remove-bot', seat: 'O' })).toEqual({ type: 'remove-bot', seat: 'O' })
    expect(parse({ type: 'change-bot', seat: '12', level: 'hard', shape: 'star' })).toEqual({
      type: 'change-bot',
      seat: '12',
      level: 'hard',
      shape: 'star',
    })
    expect(parse({ type: 'add-bot', seat: '13' })).toBeNull()
    expect(parse({ type: 'add-bot', seat: '2' })).toBeNull()
    expect(parse({ type: 'add-bot' })).toBeNull()
    expect(parse({ type: 'change-bot', seat: '3', level: 'genius' })).toBeNull()
    expect(parse({ type: 'change-bot', seat: '3', character: 'sneaky' })).toBeNull()
  })

  it('refuses everything else: unknown types, not JSON, not text, too long', () => {
    expect(parse({ type: 'hello' })).toBeNull()
    expect(parse(['move'])).toBeNull()
    expect(parse(null)).toBeNull()
    expect(parseClientMessage('{nope')).toBeNull()
    expect(parseClientMessage(new ArrayBuffer(8))).toBeNull()
    expect(parseClientMessage(undefined)).toBeNull()
    const long = JSON.stringify({
      type: 'join',
      token,
      name: 'x',
      pad: 'y'.repeat(MAX_MESSAGE_LENGTH),
    })
    expect(parseClientMessage(long)).toBeNull()
  })
})

describe('a message from the server', () => {
  const state = {
    type: 'state',
    code: 'BCDF',
    you: 'X',
    field: { width: 3, height: 3, winLength: 3 },
    seats: 2,
    round: 0,
    players: [{ id: 'X', connected: true }],
    config: { width: 3, height: 3, winLength: 3, players: ['X', 'O'] },
    moves: [{ player: 'X', x: 1, y: 1 }],
  }

  it('can be a state or an error', () => {
    expect(parseServerMessage(JSON.stringify(state))).toEqual(state)
    expect(parseServerMessage(JSON.stringify({ type: 'error', error: 'room-full' }))).toEqual({
      type: 'error',
      error: 'room-full',
    })
  })

  it('tells a room of sixteen seats, the most a world has, and no more (#281)', () => {
    expect(parseServerMessage(JSON.stringify({ ...state, seats: 16 }))).toMatchObject({ seats: 16 })
    expect(parseServerMessage(JSON.stringify({ ...state, seats: 17 }))).toBeNull()
  })

  it('says the map of a room for a world, and one from a server before maps is Europe', () => {
    const lobby = { ...state, config: undefined, moves: [], lobby: { countries: { X: 'JPN' } } }
    expect(parseServerMessage(JSON.stringify(lobby))).toMatchObject({
      lobby: { map: 'europe', countries: { X: 'JPN' } },
    })
    const asia = { ...lobby, lobby: { map: 'asia', countries: { X: 'JPN' } } }
    expect(parseServerMessage(JSON.stringify(asia))).toMatchObject({ lobby: { map: 'asia' } })
    const eurasia = { ...lobby, lobby: { map: 'eurasia', countries: { X: 'NLD', O: 'JPN' } } }
    expect(parseServerMessage(JSON.stringify(eurasia))).toMatchObject({ lobby: { map: 'eurasia' } })
  })

  it('is read with a field outside the limits of what a room can be asked for', () => {
    // Only the server holds the limits, so that an app left open can read a room made after them.
    const told = { ...state, field: { width: 24, height: 2, winLength: 12 } }
    expect(parseServerMessage(JSON.stringify(told))).toEqual(told)
  })

  it('keeps the outline of its field, and is refused with one nobody knows', () => {
    const told = { ...state, field: OUTLINE_FIELDS.plus }
    expect(parseServerMessage(JSON.stringify(told))).toEqual(told)
    const unknown = { ...state, field: { ...OUTLINE_FIELDS.plus, outline: 'ring' } }
    expect(parseServerMessage(JSON.stringify(unknown))).toBeNull()
  })

  it('is refused when it is not one of those', () => {
    const noField = { ...state, field: { width: 3, height: 3, winLength: 1.5 } }
    expect(parseServerMessage(JSON.stringify(noField))).toBeNull()
    expect(parseServerMessage(JSON.stringify({ type: 'error', error: 'whatever' }))).toBeNull()
    expect(parseServerMessage(JSON.stringify({ ...state, code: 'abcd' }))).toBeNull()
    expect(parseServerMessage('nope')).toBeNull()
    expect(parseServerMessage(5)).toBeNull()
  })
})

describe('room codes', () => {
  it.each(['BCDF', 'ZXWV', 'KLMN'])('%s is a code', (code) => {
    expect(roomCodeSchema.safeParse(code).success).toBe(true)
  })

  it.each(['bcdf', 'BCD', 'BCDFG', 'ABCD', 'BCD1', 'BCDE', ' BCD', ''])('%j is not', (code) => {
    expect(roomCodeSchema.safeParse(code).success).toBe(false)
  })
})

describe('a stored game', () => {
  const stored = {
    id: 'abcdefghijklmnop',
    finishedAt: 1_700_000_000_000,
    config: { width: 3, height: 3, winLength: 3, players: ['X', 'O'] },
    moves: [{ player: 'X', x: 0, y: 0 }],
    players: [{ id: 'X', name: 'Anna' }, { id: 'O' }],
    result: { kind: 'won', winner: 'X' },
  }

  it('is accepted, as a win or as a draw', () => {
    expect(storedGameSchema.safeParse(stored).success).toBe(true)
    expect(storedGameSchema.safeParse({ ...stored, result: { kind: 'draw' } }).success).toBe(true)
  })

  it('may say when it started, and has not to', () => {
    expect(storedGameSchema.safeParse({ ...stored, startedAt: 1_699_999_990_000 }).success).toBe(
      true,
    )
    expect(storedGameSchema.safeParse(stored).success).toBe(true)
    expect(storedGameSchema.safeParse({ ...stored, startedAt: -1 }).success).toBe(false)
    expect(storedGameSchema.safeParse({ ...stored, startedAt: 1.5 }).success).toBe(false)
  })

  it('keeps its outline, and is no game with one nobody knows', () => {
    const withOutline = (outline: string) => ({
      ...stored,
      config: { ...stored.config, outline },
    })
    expect(storedGameSchema.parse(withOutline('plus')).config.outline).toBe('plus')
    // Never read as the rectangle around it.
    expect(storedGameSchema.safeParse(withOutline('ring')).success).toBe(false)
  })

  it('is refused with an id that is no id, or a result nobody knows', () => {
    expect(storedGameSchema.safeParse({ ...stored, id: 'short' }).success).toBe(false)
    expect(storedGameSchema.safeParse({ ...stored, id: 'abcdefghijklmno!' }).success).toBe(false)
    expect(storedGameSchema.safeParse({ ...stored, result: { kind: 'lost' } }).success).toBe(false)
    expect(storedGameSchema.safeParse({ ...stored, finishedAt: -1 }).success).toBe(false)
  })
})

describe('the field of a room', () => {
  it('is accepted with odd sides and a row within the limits', () => {
    for (const field of [
      { width: 3, height: 3, winLength: 3 },
      { width: 7, height: 5, winLength: 5 },
      { width: 19, height: 19, winLength: 9 },
      { width: 3, height: 19, winLength: 9 },
      { width: 5, height: 5, winLength: 4 },
      { width: 7, height: 7, winLength: 6 },
      { width: 3, height: 9, winLength: 8 },
    ]) {
      expect(fieldSchema.safeParse(field).success, JSON.stringify(field)).toBe(true)
    }
  })

  it('is refused with an even side', () => {
    expect(fieldSchema.safeParse({ width: 4, height: 3, winLength: 3 }).success).toBe(false)
    expect(fieldSchema.safeParse({ width: 3, height: 6, winLength: 3 }).success).toBe(false)
  })

  it('is refused outside the limits, and when the row is longer than the field', () => {
    expect(fieldSchema.safeParse({ width: 1, height: 3, winLength: 3 }).success).toBe(false)
    expect(fieldSchema.safeParse({ width: 21, height: 3, winLength: 3 }).success).toBe(false)
    expect(fieldSchema.safeParse({ width: 19, height: 19, winLength: 10 }).success).toBe(false)
    expect(fieldSchema.safeParse({ width: 5, height: 5, winLength: 6 }).success).toBe(false)
    expect(fieldSchema.safeParse({ width: 3, height: 3, winLength: 4 }).success).toBe(false)
    expect(fieldSchema.safeParse({ width: 3, height: 3, winLength: 2 }).success).toBe(false)
  })

  it('may be an outline, exactly as it comes', () => {
    for (const field of Object.values(OUTLINE_FIELDS)) {
      expect(fieldSchema.parse(field)).toEqual(field)
      expect(roomSettingsSchema.parse({ ...field, players: 3 })).toEqual({ ...field, players: 3 })
    }
  })

  it('is refused as an outline with a size or a row of its own, or a name nobody knows', () => {
    const { pyramid } = OUTLINE_FIELDS
    for (const field of [
      { ...pyramid, width: 11 },
      { ...pyramid, height: 9 },
      { ...pyramid, winLength: 3 },
      { ...pyramid, outline: 'plus' },
      { ...pyramid, outline: 'ring' },
    ]) {
      expect(fieldSchema.safeParse(field).success, JSON.stringify(field)).toBe(false)
      expect(roomSettingsSchema.safeParse(field).success, JSON.stringify(field)).toBe(false)
    }
  })

  it('is refused when it is not whole numbers', () => {
    expect(fieldSchema.safeParse({ width: 3.5, height: 3, winLength: 3 }).success).toBe(false)
    expect(fieldSchema.safeParse({ width: '5', height: 5, winLength: 3 }).success).toBe(false)
    expect(fieldSchema.safeParse({ width: 5, height: 5 }).success).toBe(false)
  })
})

describe('what a room is made with', () => {
  const field = { width: 15, height: 15, winLength: 5 }

  it('is the field, and how many people may play', () => {
    expect(roomSettingsSchema.safeParse(field).success).toBe(true)
    for (const players of [2, 3, 7, 12]) {
      expect(roomSettingsSchema.safeParse({ ...field, players }).success, `${players}`).toBe(true)
    }
  })

  it('is refused with more people than the field takes', () => {
    const smaller = { width: 7, height: 7, winLength: 5 }
    expect(roomSettingsSchema.safeParse({ ...smaller, players: 9 }).success).toBe(true)
    expect(roomSettingsSchema.safeParse({ ...smaller, players: 10 }).success).toBe(false)
    const classic = { width: 3, height: 3, winLength: 3 }
    expect(roomSettingsSchema.safeParse(classic).success).toBe(true)
    expect(roomSettingsSchema.safeParse({ ...classic, players: 3 }).success).toBe(true)
    expect(roomSettingsSchema.safeParse({ ...classic, players: 4 }).success).toBe(false)
  })

  it('can be for a world: a field of more than 36 cells and at most eight people', () => {
    const world = { width: 7, height: 7, winLength: 5, world: true }
    expect(roomSettingsSchema.parse({ ...world, players: 8 })).toEqual({ ...world, players: 8 })
    expect(roomSettingsSchema.safeParse({ ...world, players: 9 }).success).toBe(false)
    expect(roomSettingsSchema.safeParse({ ...field, players: 9, world: true }).success).toBe(false)
    expect(roomSettingsSchema.safeParse({ ...world, width: 5, height: 5 }).success).toBe(false)
    expect(roomSettingsSchema.safeParse({ ...world, world: false }).success).toBe(false)
  })

  it('takes sixteen players to a world on Eurasia, whatever its field, and eight on the other maps (#281)', () => {
    const world = { width: 7, height: 7, winLength: 5, world: true }
    // 7 × 7 takes nine players in a game; a world's battles are two, so the field doesn't count.
    expect(roomSettingsSchema.parse({ ...world, map: 'eurasia', players: 16 })).toEqual({
      ...world,
      map: 'eurasia',
      players: 16,
    })
    expect(roomSettingsSchema.safeParse({ ...world, map: 'eurasia', players: 17 }).success).toBe(
      false,
    )
    for (const map of ['europe', 'asia', undefined]) {
      expect(roomSettingsSchema.safeParse({ ...world, map, players: 8 }).success).toBe(true)
      expect(roomSettingsSchema.safeParse({ ...world, map, players: 9 }).success).toBe(false)
    }
    // A game keeps two to twelve, and the rule of its field.
    expect(roomSettingsSchema.safeParse({ ...field, players: 13 }).success).toBe(false)
    expect(roomSettingsSchema.safeParse({ ...field, players: 12 }).success).toBe(true)
  })

  it('names the map of a world, and only of a world (#182)', () => {
    const game = { width: 7, height: 7, winLength: 5 }
    const world = { ...game, world: true }
    expect(roomSettingsSchema.parse({ ...world, map: 'asia' })).toEqual({ ...world, map: 'asia' })
    expect(roomSettingsSchema.parse({ ...world, map: 'eurasia' })).toEqual({
      ...world,
      map: 'eurasia',
    })
    expect(roomSettingsSchema.safeParse({ ...world, map: 'europe' }).success).toBe(true)
    expect(roomSettingsSchema.safeParse({ ...world, map: 'africa' }).success).toBe(false)
    expect(roomSettingsSchema.safeParse({ ...game, map: 'asia' }).success).toBe(false)
  })

  it('is refused with fewer than two or more than twelve people, or half a person', () => {
    for (const players of [0, 1, 13, 100, 2.5, '3']) {
      expect(roomSettingsSchema.safeParse({ ...field, players }).success, `${players}`).toBe(false)
    }
  })

  it('is refused with a field that is no field, whoever plays', () => {
    expect(roomSettingsSchema.safeParse({ ...field, width: 4, players: 3 }).success).toBe(false)
  })

  it('is refused when it asks for a helper: a room never has a team', () => {
    expect(roomSettingsSchema.safeParse({ ...field, helpers: ['cross'] }).success).toBe(false)
    expect(roomSettingsSchema.safeParse({ ...field, helpers: [] }).success).toBe(false)
    expect(roomSettingsSchema.safeParse(field).success).toBe(true)
  })

  it('may be asked to start the game, and to nothing else with it', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'start' }))).toEqual({ type: 'start' })
  })
})

describe('the config and the move of a game', () => {
  const base = { width: 3, height: 3, winLength: 3, players: ['cross', 'circle'] }

  it('are read as they were stored before helpers, and with them', () => {
    expect(configSchema.parse(base)).toEqual(base)
    expect(moveSchema.parse({ player: 'cross', x: 0, y: 1 })).toEqual({
      player: 'cross',
      x: 0,
      y: 1,
    })
    expect(configSchema.parse({ ...base, helpers: ['cross'] })).toEqual({
      ...base,
      helpers: ['cross'],
    })
    expect(moveSchema.parse({ player: 'cross', x: 0, y: 1, helper: true })).toEqual({
      player: 'cross',
      x: 0,
      y: 1,
      helper: true,
    })
  })

  it('refuse a helper that is not a list of sides, and a flag that is not true', () => {
    expect(configSchema.safeParse({ ...base, helpers: 'cross' }).success).toBe(false)
    expect(configSchema.safeParse({ ...base, helpers: [1] }).success).toBe(false)
    expect(moveSchema.safeParse({ player: 'cross', x: 0, y: 1, helper: false }).success).toBe(false)
  })

  it('are told without helpers: the field of a room is only a field', () => {
    expect(toldFieldSchema.parse({ ...base, helpers: ['cross'] })).not.toHaveProperty('helpers')
  })

  it('keep the setting for tools and the kind of a tool move, and take nothing else there', () => {
    const config = { ...base, tools: true }
    const move = { player: 'cross', x: 0, y: 1, kind: 'bomb' }
    expect(configSchema.parse(config)).toEqual(config)
    expect(moveSchema.parse(move)).toEqual(move)
    expect(configSchema.safeParse({ ...base, tools: false }).success).toBe(false)
    expect(moveSchema.safeParse({ ...move, kind: 'saw' }).success).toBe(false)
  })
})
