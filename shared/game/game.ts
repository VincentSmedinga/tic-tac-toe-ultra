/**
 * The game engine: noughts and crosses on a `width` × `height` field, for any number of players,
 * where `winLength` marks in a row win. Pure and immutable, no browser or Node APIs, so the app and
 * the server run exactly the same rules. Classic tic-tac-toe is `{ width: 3, height: 3,
 * winLength: 3, players: ['X', 'O'] }`. With an `outline` (outline.ts) only some cells of the
 * `width` × `height` box exist. A side can have a helper: two controllers take turns making that
 * side's marks, all with the side's shape (see `GameConfig.helpers`). In a game with tools a move
 * can also take marks off the field (tools.ts).
 */
import { canStillWin } from './dead.ts'
import { cellCount, hasCell, OUTLINES } from './outline.ts'
import type { OutlineId } from './outline.ts'
import { anyToolsLeft, removedBy, toolsLeft } from './tools.ts'
import type { Pawn, Tool } from './tools.ts'

/** Who plays: the engine only knows this id; which shape a player gets is up to the app. */
export type PlayerId = string

export interface GameConfig {
  readonly width: number
  readonly height: number
  /** How many marks in a row win. */
  readonly winLength: number
  /** The players, in turn order: the first one starts. */
  readonly players: readonly PlayerId[]
  /**
   * Which cells of the box exist; without it all of them do, and a rectangle is stored without it.
   * `width` and `height` are then the size of that outline.
   */
  readonly outline?: OutlineId
  /**
   * The sides (ids from `players`) that have a helper; without it nobody has one. A helper is not a
   * player: it has no id and no shape, its marks are the side's own, so lines, wins and draws are
   * the side's. The sides still take turns in the order of `players`, and inside a side with a
   * helper its own marks alternate leader, helper, leader, helper, starting with the leader.
   */
  readonly helpers?: readonly PlayerId[]
  /**
   * The game is played with tools: every player has one eraser and one bomb per game (tools.ts).
   * Without it nobody has any. Never stored as `false`, and never together with helpers.
   */
  readonly tools?: true
}

/** A cell of the field: `x` counts columns and `y` rows, both from 0 at the top left. */
export interface Cell {
  readonly x: number
  readonly y: number
}

export interface Move extends Cell {
  /** The side that makes the mark: the id of a player, which is its shape. */
  readonly player: PlayerId
  /**
   * True when the side's helper makes the mark. Without the flag it is the leader, so a game stored
   * before helpers reads as it was played. Never stored as `false`.
   */
  readonly helper?: true
  /**
   * What the player does at the cell; without it they put a mark there. `erase` takes one pawn of
   * another side off, `bomb` the pawn and its neighbours (tools.ts). Which cells that empties is
   * not stored: it follows from the position.
   */
  readonly kind?: Tool
}

export type GameStatus =
  | { readonly kind: 'playing'; readonly next: PlayerId }
  /**
   * `lines` are all the lines the last move completes, each the whole unbroken run through it, so at
   * least `winLength` cells: a corner can win a row and a column at once, a middle cell more.
   */
  | {
      readonly kind: 'won'
      readonly winner: PlayerId
      readonly lines: readonly (readonly Cell[])[]
    }
  /**
   * Nobody can win any more: the field is full, or no line of `winLength` can be completed by
   * anyone, whatever the rest of the moves are (`canStillWin`), so the game stops with empty cells.
   */
  | { readonly kind: 'draw' }

export interface GameState {
  readonly config: GameConfig
  /**
   * Row by row through the box: the cell at (x, y) is `cells[y * width + x]`; null while empty.
   * A cell the outline leaves out is null for ever: ask `hasCell` whether a cell exists.
   */
  readonly cells: readonly (PlayerId | null)[]
  /** Every move played, in order: with `config` this is the whole game, and enough to replay it. */
  readonly moves: readonly Move[]
  /** The turns taken, which is `moves.length`: after a removal there are fewer marks than that. */
  readonly moveCount: number
  /** The pawns the last move took off the field; only there when it was a removal. */
  readonly removed?: readonly Pawn[]
  readonly status: GameStatus
}

export type MoveError =
  | 'game-over'
  | 'not-your-turn'
  | 'out-of-bounds'
  | 'cell-taken'
  /** A tool in a game that is played without them. */
  | 'no-tools'
  /** This player has used this tool already. */
  | 'tool-used'
  /** The tool can't be aimed there: an empty cell, or the eraser on the player's own pawn. */
  | 'bad-target'

export type MoveResult =
  | { readonly ok: true; readonly state: GameState }
  | { readonly ok: false; readonly error: MoveError }

/** Right, down, down-right and down-left: each is a line through a cell, together with its opposite. */
const DIRECTIONS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
] as const

/** Starts a game on an empty field. Throws a `RangeError` when the config can't make a game. */
export function createGame(config: GameConfig): GameState {
  const { width, height, winLength, players, outline, helpers, tools } = config
  if (!Number.isInteger(width) || width < 1)
    throw new RangeError('width must be a whole number of at least 1')
  if (!Number.isInteger(height) || height < 1)
    throw new RangeError('height must be a whole number of at least 1')
  if (!Number.isInteger(winLength) || winLength < 2)
    throw new RangeError('winLength must be a whole number of at least 2')
  if (winLength > Math.max(width, height))
    throw new RangeError('winLength does not fit on the field, so nobody could win')
  if (outline !== undefined) {
    // A config can come from storage or from a message, so the name is looked up, not trusted.
    if (!Object.hasOwn(OUTLINES, outline)) throw new RangeError('unknown outline')
    if (width !== OUTLINES[outline].width || height !== OUTLINES[outline].height)
      throw new RangeError('width and height must be those of the outline')
  }
  if (players.length < 2) throw new RangeError('a game needs at least two players')
  if (new Set(players).size !== players.length) throw new RangeError('players must be different')
  if (helpers !== undefined) {
    if (helpers.some((side) => !players.includes(side)))
      throw new RangeError('a helper belongs to a player')
    if (new Set(helpers).size !== helpers.length)
      throw new RangeError('a player has at most one helper')
  }
  if (tools === true && helpers !== undefined && helpers.length > 0)
    throw new RangeError('a game with tools has no helpers')

  const [first] = players
  if (first === undefined) throw new RangeError('a game needs at least two players')
  return {
    config: {
      width,
      height,
      winLength,
      players: [...players],
      ...(outline === undefined ? {} : { outline }),
      ...(helpers === undefined ? {} : { helpers: [...helpers] }),
      ...(tools === true ? { tools } : {}),
    },
    cells: new Array<PlayerId | null>(width * height).fill(null),
    moves: [],
    moveCount: 0,
    status: { kind: 'playing', next: first },
  }
}

/** The player on a cell, null when it is empty, undefined when the cell is off the field. */
export function getCell(state: GameState, { x, y }: Cell): PlayerId | null | undefined {
  if (!hasCell(state.config, x, y)) return undefined
  return state.cells[y * state.config.width + x]
}

/**
 * Plays a move and returns the new state; `state` itself is never changed. A move that breaks a
 * rule comes back as `{ ok: false, error }`, so the server can answer the player who sent it.
 */
export function applyMove(state: GameState, move: Move): MoveResult {
  const { config, status } = state
  if (status.kind !== 'playing') return fail('game-over')
  if (
    move.player !== status.next ||
    (move.helper === true) !== seatAt(config, state.moveCount).helper
  )
    return fail('not-your-turn')
  if (move.kind !== undefined) return applyTool(state, move, move.kind)
  if (!hasCell(config, move.x, move.y)) return fail('out-of-bounds')
  if (getCell(state, move) !== null) return fail('cell-taken')

  const cells = state.cells.with(move.y * config.width + move.x, move.player)
  const moveCount = state.moveCount + 1
  const moves = [...state.moves, stored(move)]
  const next: GameState = { config, cells, moves, moveCount, status }

  const lines = findLines(next, move)
  if (lines.length > 0) {
    return succeed({ ...next, status: { kind: 'won', winner: move.player, lines } })
  }
  // A full field is a draw, also with tools unused. It is the marks that count, not the turns.
  const marks = config.tools === true ? cells.filter((cell) => cell !== null).length : moveCount
  if (marks === cellCount(config)) return succeed({ ...next, status: { kind: 'draw' } })
  return succeed(passTurn(next, move.player))
}

/** A tool instead of a mark, on the player's turn. It only takes marks away, so it never wins. */
function applyTool(state: GameState, move: Move, tool: Tool): MoveResult {
  const { config, status } = state
  if (config.tools !== true) return fail('no-tools')
  if (!toolsLeft(state, move.player).includes(tool)) return fail('tool-used')
  if (!hasCell(config, move.x, move.y)) return fail('out-of-bounds')
  const removed = removedBy(state, tool, move, move.player)
  if (removed.length === 0) return fail('bad-target')

  const cells = [...state.cells]
  for (const { x, y } of removed) cells[y * config.width + x] = null
  const next: GameState = {
    config,
    cells,
    moves: [...state.moves, stored(move)],
    moveCount: state.moveCount + 1,
    removed,
    status,
  }
  return succeed(passTurn(next, move.player))
}

/**
 * The turn goes to the next player, unless nobody can win any more. While a player has a tool left
 * that can't be told: a removal can bring a line back to life.
 */
function passTurn(state: GameState, player: PlayerId): GameState {
  const { config, cells } = state
  const following = playerAfter(config, player)
  if (!anyToolsLeft(state) && !canStillWin(config, cells, following))
    return { ...state, status: { kind: 'draw' } }
  return { ...state, status: { kind: 'playing', next: following } }
}

/**
 * Whether `player` would complete a line by putting a mark on the empty cell `at`, whoever's turn
 * it is. A look at the position, never a move: the state is not changed and nothing is checked
 * about the turn, so a position can be asked what each player threatens. A cell that is taken or
 * off the field completes nothing.
 */
export function completesLine(state: GameState, at: Cell, player: PlayerId): boolean {
  if (getCell(state, at) !== null) return false
  return findLines(state, { ...at, player }).length > 0
}

/**
 * Who is to move after `moveCount` moves, and whether it is that side's helper. The sides take
 * turns in the order of `players`, so the side is `players[moveCount % count]`, and a side's own
 * marks alternate leader, helper: the helper makes the odd ones. Needs no look at the moves.
 */
function seatAt(config: GameConfig, moveCount: number): { side: PlayerId; helper: boolean } {
  const { players, helpers } = config
  const side = players[moveCount % players.length]
  if (side === undefined) throw new Error('unreachable: a game has players')
  const odd = Math.floor(moveCount / players.length) % 2 === 1
  return { side, helper: odd && helpers?.includes(side) === true }
}

/**
 * Who makes the next mark of a game in play: the side (which is `status.next`) and whether it is
 * the side's helper, which is the `helper` flag the next move has to carry. Null when the game is
 * over. For whoever has to draw whose turn it is, or to build a move: the app, the computer, the
 * replay.
 */
export function mover(
  state: GameState,
): { readonly side: PlayerId; readonly helper: boolean } | null {
  if (state.status.kind !== 'playing') return null
  return seatAt(state.config, state.moveCount)
}

/** The cells the helpers marked, in the order they were marked: for drawing a helper's marks apart. */
export function helperCells(state: GameState): Cell[] {
  return state.moves.filter((move) => move.helper === true).map(({ x, y }) => ({ x, y }))
}

/**
 * What the engine keeps of a move, so extra properties of what a caller passes in (a message from
 * a client, say) never end up in a stored game; the helper flag only when it is set.
 */
function stored({ player, x, y, helper, kind }: Move): Move {
  return {
    player,
    x,
    y,
    ...(helper === true ? { helper } : {}),
    ...(kind === undefined ? {} : { kind }),
  }
}

function playerAfter(config: GameConfig, player: PlayerId): PlayerId {
  const following = config.players[(config.players.indexOf(player) + 1) % config.players.length]
  if (following === undefined)
    throw new Error('unreachable: the player of a move is one of the players')
  return following
}

/**
 * Puts a mark on a game that was already drawn early, and leaves it drawn. Only for reading back a
 * game stored before the engine ended a dead position: it was played on until the field was full,
 * so its moves keep coming after the draw. The same rules apply (turn order, on the field, a free
 * cell); only the status stays what it is. Never for a game being played. No game with tools was
 * ever played on, and no tool works here.
 */
export function applyMoveAfterDraw(state: GameState, move: Move): MoveResult {
  const { config, status, moves } = state
  const last = moves[moves.length - 1]
  if (status.kind !== 'draw' || last === undefined || state.moveCount >= cellCount(config))
    return fail('game-over')
  if (config.tools === true || move.kind !== undefined) return fail('game-over')
  if (
    move.player !== playerAfter(config, last.player) ||
    (move.helper === true) !== seatAt(config, state.moveCount).helper
  )
    return fail('not-your-turn')
  if (!hasCell(config, move.x, move.y)) return fail('out-of-bounds')
  if (getCell(state, move) !== null) return fail('cell-taken')
  return succeed({
    ...state,
    cells: state.cells.with(move.y * config.width + move.x, move.player),
    moves: [...moves, stored(move)],
    moveCount: state.moveCount + 1,
  })
}

function fail(error: MoveError): MoveResult {
  return { ok: false, error }
}

function succeed(state: GameState): MoveResult {
  return { ok: true, state }
}

/**
 * The winning lines through the cell just played, one at most per direction. Only the four lines
 * through that cell can have become a win, so this costs the same on a huge field as on a small one.
 */
function findLines(state: GameState, { x, y, player }: Move): Cell[][] {
  const ray = (dx: number, dy: number): Cell[] => {
    const cells: Cell[] = []
    for (
      let cell = { x: x + dx, y: y + dy };
      getCell(state, cell) === player;
      cell = { x: cell.x + dx, y: cell.y + dy }
    ) {
      cells.push(cell)
    }
    return cells
  }

  const lines: Cell[][] = []
  for (const [dx, dy] of DIRECTIONS) {
    const line = [...ray(-dx, -dy).reverse(), { x, y }, ...ray(dx, dy)]
    if (line.length >= state.config.winLength) lines.push(line)
  }
  return lines
}
