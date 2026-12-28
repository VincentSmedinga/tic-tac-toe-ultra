/**
 * Who this browser is, kept in its localStorage: a token that the room knows a player by when
 * they come back, and the name they last typed. localStorage can be off (a private window, blocked
 * site data), so everything falls back to memory, and the game works without it.
 */

import { houseCodeSchema } from '../../shared/house-protocol.ts'
import { MAX_NAME_LENGTH, roomCodeSchema, shapeSchema, tokenSchema } from '../../shared/protocol.ts'
import { isValidField, isValidPlayerCount, maxPlayers } from '../../shared/room.ts'
import type { FieldSettings } from '../../shared/room.ts'
import type { ShapeId } from '../../shared/shapes.ts'
import { worldIdSchema } from '../../shared/world-protocol.ts'
import { WORLD_PLAYERS_LIMIT, isWorldField, worldPlayersMax } from '../../shared/world/rules.ts'

const TOKEN_KEY = 'tic-tac-toe-ultra.token'
const NAME_KEY = 'tic-tac-toe-ultra.name'
const ROOM_KEY = 'tic-tac-toe-ultra.room'
const HOUSE_KEY = 'tic-tac-toe-ultra.house'
const SHAPE_KEY = 'tic-tac-toe-ultra.shape'
const CHOICE_KEY = 'tic-tac-toe-ultra.new-room'
const WORLD_KEY = 'tic-tac-toe-ultra.world'
const BOT_MODE_KEY = 'tic-tac-toe-ultra.bot-mode'

let memoryToken: string | null = null
let memoryName = ''
let memoryRoom: string | null = null
let memoryHouse: string | null = null
let memoryShape: ShapeId | null = null
let memoryChoice: string | null = null
let memoryWorld: string | null = null
let memoryBotMode: string | null = null

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/** The token of this browser; made the first time it is asked for. */
export function getToken(): string {
  const store = storage()
  if (store) {
    try {
      let token = store.getItem(TOKEN_KEY)
      // Whatever is in storage may be anything: a token the room would refuse is made again.
      if (token === null || !tokenSchema.safeParse(token).success) {
        token = crypto.randomUUID()
        store.setItem(TOKEN_KEY, token)
      }
      return token
    } catch {
      // Reading or writing failed after all: carry on without.
    }
  }
  memoryToken ??= crypto.randomUUID()
  return memoryToken
}

/**
 * A name as the room accepts it: no control, invisible or unassigned characters (a pasted
 * zero-width space, say), no spaces around it, and not longer than a name may be (cut between
 * characters, never in the middle of one).
 */
export function sanitizeName(name: string): string {
  let result = ''
  for (const character of name.replace(/\p{C}/gu, '').trim()) {
    if ((result + character).length > MAX_NAME_LENGTH) break
    result += character
  }
  return result.trim()
}

export function getName(): string {
  const store = storage()
  if (store) {
    try {
      return store.getItem(NAME_KEY) ?? ''
    } catch {
      // Fall back to what was typed this visit.
    }
  }
  return memoryName
}

export function setName(name: string): void {
  const clean = sanitizeName(name)
  memoryName = clean
  try {
    storage()?.setItem(NAME_KEY, clean)
  } catch {
    // Not remembered, but it still counts for this visit.
  }
}

/** The room this browser last sat in, so that the start screen can offer to go back to it. */
export function getLastRoom(): string | null {
  const store = storage()
  let code = memoryRoom
  if (store) {
    try {
      code = store.getItem(ROOM_KEY)
    } catch {
      // Fall back to what was remembered this visit.
    }
  }
  return code !== null && roomCodeSchema.safeParse(code).success ? code : null
}

export function setLastRoom(code: string): void {
  memoryRoom = code
  try {
    storage()?.setItem(ROOM_KEY, code)
  } catch {
    // Not remembered, but it still counts for this visit.
  }
}

/** The room is gone, or full, or was left for good: it is no use to offer it again. */
export function clearLastRoom(): void {
  memoryRoom = null
  try {
    storage()?.removeItem(ROOM_KEY)
  } catch {
    // Nothing to clear.
  }
}

/** The house this browser was last in, so that the start screen can offer to go back to it. */
export function getLastHouse(): string | null {
  const store = storage()
  let code = memoryHouse
  if (store) {
    try {
      code = store.getItem(HOUSE_KEY)
    } catch {
      // Fall back to what was remembered this visit.
    }
  }
  return code !== null && houseCodeSchema.safeParse(code).success ? code : null
}

export function setLastHouse(code: string): void {
  memoryHouse = code
  try {
    storage()?.setItem(HOUSE_KEY, code)
  } catch {
    // Not remembered, but it still counts for this visit.
  }
}

/** The house is gone: it is no use to offer it again. */
export function clearLastHouse(): void {
  memoryHouse = null
  try {
    storage()?.removeItem(HOUSE_KEY)
  } catch {
    // Nothing to clear.
  }
}

/** The shape this browser played with last, to ask for it again: null when there is none yet. */
export function getShape(): ShapeId | null {
  const store = storage()
  let shape: string | null = memoryShape
  if (store) {
    try {
      shape = store.getItem(SHAPE_KEY)
    } catch {
      // Fall back to what was remembered this visit.
    }
  }
  const parsed = shapeSchema.safeParse(shape)
  return parsed.success ? parsed.data : null
}

export function setShape(shape: ShapeId): void {
  memoryShape = shape
  try {
    storage()?.setItem(SHAPE_KEY, shape)
  } catch {
    // Not remembered, but it still counts for this visit.
  }
}

/** What a new room was last made with: how many players, and which field. */
export interface RoomChoice {
  players: number
  field: FieldSettings
  /** With the eraser and the bomb, also kept while the field is too small for them. */
  tools?: boolean
  /** The room was for a world its people play together. */
  world?: boolean
}

function isValidWorldPlayerCount(count: number): boolean {
  return Number.isInteger(count) && count >= 2 && count <= WORLD_PLAYERS_LIMIT
}

/** The last choice for a new room, or null when there is none yet or it is no longer a good one. */
export function getRoomChoice(): RoomChoice | null {
  const store = storage()
  let raw = memoryChoice
  if (store) {
    try {
      raw = store.getItem(CHOICE_KEY)
    } catch {
      // Fall back to what was remembered this visit.
    }
  }
  if (raw === null) return null
  try {
    const { players, field, world, tools } = JSON.parse(raw) as RoomChoice
    const { width, height, winLength, outline } = field
    const checked = { width, height, winLength, ...(outline === undefined ? {} : { outline }) }
    // A world's choice may be for sixteen (Eurasia); the start screen opens on Europe, which takes eight.
    const valid = world === true ? isValidWorldPlayerCount(players) : isValidPlayerCount(players)
    if (!valid || !isValidField(checked)) return null
    const kept = tools === true ? { tools } : {}
    // A world needs a field a world takes; a choice that isn't one is a choice for a game.
    if (world !== true || !isWorldField(checked)) {
      // A choice from before fields had a limit may be for more players than its field takes.
      return { players: Math.min(players, maxPlayers(checked)), field: checked, ...kept }
    }
    return {
      players: Math.min(players, worldPlayersMax(undefined)),
      field: checked,
      world: true,
      ...kept,
    }
  } catch {
    return null
  }
}

export function setRoomChoice(choice: RoomChoice): void {
  memoryChoice = JSON.stringify(choice)
  try {
    storage()?.setItem(CHOICE_KEY, memoryChoice)
  } catch {
    // Not remembered, but it still counts for this visit.
  }
}

/** The world this browser played last, so that "Tegen een bot" can offer to go on with it. */
export function getLastWorld(): string | null {
  const store = storage()
  let id = memoryWorld
  if (store) {
    try {
      id = store.getItem(WORLD_KEY)
    } catch {
      // Fall back to what was remembered this visit.
    }
  }
  return id !== null && worldIdSchema.safeParse(id).success ? id : null
}

export function setLastWorld(id: string): void {
  memoryWorld = id
  try {
    storage()?.setItem(WORLD_KEY, id)
  } catch {
    // Not remembered, but it still counts for this visit.
  }
}

/** The world is gone or isn't this browser's: it is no use to offer it again. */
export function clearLastWorld(): void {
  memoryWorld = null
  try {
    storage()?.removeItem(WORLD_KEY)
  } catch {
    // Nothing to clear.
  }
}

/** What "Tegen een bot" is for: one game, or a world of countries. */
export type BotMode = 'single' | 'world'

/** The choice made last on "Tegen een bot": one game until somebody chooses a world. */
export function getBotMode(): BotMode {
  const store = storage()
  let mode = memoryBotMode
  if (store) {
    try {
      mode = store.getItem(BOT_MODE_KEY)
    } catch {
      // Fall back to what was remembered this visit.
    }
  }
  return mode === 'world' ? 'world' : 'single'
}

export function setBotMode(mode: BotMode): void {
  memoryBotMode = mode
  try {
    storage()?.setItem(BOT_MODE_KEY, mode)
  } catch {
    // Not remembered, but it still counts for this visit.
  }
}
