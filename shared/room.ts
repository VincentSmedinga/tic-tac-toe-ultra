import { cellCount, OUTLINES } from './game/index.ts'
import type { GameConfig, OutlineId, PlayerId } from './game/index.ts'

/**
 * How many people a room can have: from two to one for every shape. Whoever makes the room says
 * how many seats it has, two being what it is when nobody says anything.
 */
export const PLAYER_LIMITS = { min: 2, max: 12 } as const
export const DEFAULT_PLAYERS = 2

/**
 * A seat of a room, in the order people join: the first to join has the first seat, and is the one
 * who may start the game. A seat is not a player of the game: the player is the shape that whoever
 * sits there has chosen. The seats are named `X`, `O`, `3`, `4`, … (the first two as they always were).
 */
export function seatId(index: number): string {
  return index === 0 ? 'X' : index === 1 ? 'O' : (index + 1).toString()
}

/** Where a seat is, counted from 0: the other way round from `seatId`; NaN for no seat. */
export function seatIndex(id: string): number {
  if (id === 'X') return 0
  if (id === 'O') return 1
  return /^\d+$/.test(id) && Number(id) >= 3 ? Number(id) - 1 : Number.NaN
}

/**
 * A guest of a room made by a house, who watches and has no seat: `g1`, `g2`, … in the order the
 * guests came in, counted from 1 and never given twice in a room.
 */
export function guestId(number: number): string {
  return `g${number.toString()}`
}

export function isValidPlayerCount(count: number): boolean {
  return Number.isInteger(count) && count >= PLAYER_LIMITS.min && count <= PLAYER_LIMITS.max
}

/** The field of a room: how big it is and how many marks in a row win. */
export interface FieldSettings {
  readonly width: number
  readonly height: number
  readonly winLength: number
  /** Which cells exist, for a field that is not a rectangle: then one of `OUTLINE_FIELDS`. */
  readonly outline?: OutlineId
}

/**
 * How big a field may be, and how long a winning row: what the room and the start screen allow.
 * The sides are odd (3, 5, … 19), so a field has a middle; the row is any whole number from 3 to 9.
 */
export const FIELD_LIMITS = { minSide: 3, maxSide: 19, minWin: 3, maxWin: 9 } as const

/**
 * The most players a field takes: as many as there are rows of `winLength` in its cells, so that
 * each of them could have the marks a win needs, and never more than twelve. Classic 3 × 3 takes
 * three, 5 × 5 with four in a row six, 7 × 7 with five nine, 15 × 15 twelve; an outline counts the
 * cells it has. A room, a house and the start screens all keep to it.
 */
export function maxPlayers(field: FieldSettings): number {
  return Math.min(PLAYER_LIMITS.max, Math.floor(cellCount(field) / field.winLength))
}

/** The smallest field that is played with tools has more cells than this. */
const TOOLS_OVER_CELLS = 36

/**
 * Whether a game on this field can be played with the eraser and the bomb: only one of more than 36
 * cells, since on 3 × 3 the first player always wins with them (docs/plan.md, Bom en gum).
 */
export function allowsTools(field: FieldSettings): boolean {
  return cellCount(field) > TOOLS_OVER_CELLS
}

/** Classic tic-tac-toe, which a room is when nobody asks for anything else. */
export const CLASSIC_FIELD: FieldSettings = { width: 3, height: 3, winLength: 3 }

/** The field the start screen offers as ready-made choices, besides choosing your own. */
export const FIELD_PRESETS: readonly (FieldSettings & { id: 'classic' | 'bigger' | 'big' })[] = [
  { id: 'classic', ...CLASSIC_FIELD },
  { id: 'bigger', width: 7, height: 7, winLength: 5 },
  { id: 'big', width: 15, height: 15, winLength: 5 },
]

/**
 * The fields that are not a rectangle. Each has one size and one row: a room takes it exactly as it
 * is here, there is no size to choose.
 */
export const OUTLINE_FIELDS: Readonly<Record<OutlineId, FieldSettings>> = {
  pyramid: outlineField('pyramid', 5),
  plus: outlineField('plus', 5),
}

function outlineField(outline: OutlineId, winLength: number): FieldSettings {
  const { width, height } = OUTLINES[outline]
  return { width, height, winLength, outline }
}

/** The odd numbers from `from` to `to`, which is what a side can be. */
export function oddNumbers(from: number, to: number): number[] {
  return Array.from({ length: Math.floor((to - from) / 2) + 1 }, (_, index) => from + index * 2)
}

/**
 * Whether a field is one a room accepts: a rectangle with odd sides and a row within the limits
 * that fits, or one of the outlines as it is.
 */
export function isValidField({ width, height, winLength, outline }: FieldSettings): boolean {
  if (outline !== undefined) {
    if (!Object.hasOwn(OUTLINE_FIELDS, outline)) return false
    const field = OUTLINE_FIELDS[outline]
    return field.width === width && field.height === height && field.winLength === winLength
  }
  const { minSide, maxSide, minWin, maxWin } = FIELD_LIMITS
  const within = (n: number, min: number, max: number) =>
    Number.isInteger(n) && n >= min && n <= max
  const isSide = (n: number) => within(n, minSide, maxSide) && n % 2 === 1
  return (
    isSide(width) &&
    isSide(height) &&
    within(winLength, minWin, maxWin) &&
    // A row longer than both sides could never be made: nobody could win.
    winLength <= Math.max(width, height)
  )
}

/**
 * The game of a round, played with the shapes the seats have chosen (`shapes`, in seat order) on
 * the field of the room. The player who starts alternates every round, so after a rematch the
 * other one starts. With `tools` it is played with the eraser and the bomb.
 */
export function roomConfig(
  round: number,
  shapes: readonly PlayerId[],
  field: FieldSettings = CLASSIC_FIELD,
  tools?: true,
): GameConfig {
  const shift = round % Math.max(shapes.length, 1)
  return {
    width: field.width,
    height: field.height,
    winLength: field.winLength,
    players: [...shapes.slice(shift), ...shapes.slice(0, shift)],
    ...(field.outline === undefined ? {} : { outline: field.outline }),
    ...(tools === true ? { tools } : {}),
  }
}

/** Room codes are four consonants: no vowels, so they never spell a word, and easy to read out. */
export const ROOM_CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ'
export const ROOM_CODE_LENGTH = 4
