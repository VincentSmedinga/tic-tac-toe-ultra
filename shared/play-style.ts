/**
 * Reading how somebody plays: which character of the computer player their moves look most like,
 * and at which level they play, from the games they played. Pure, so the app (which keeps the
 * games on the device) and the training script (`scripts/play-style-train.ts`) run the same code.
 *
 * Per game it replays the position before each move in which the player could neither win nor had
 * to block, ranks the empty cells near the marks by what each character's own taste (`TASTES`)
 * thinks of them, and notes where the chosen cell came in; it also counts the wins and blocks that
 * were missed. Over several games the character is the taste whose ranking explains the choices
 * best, and the level is the one whose misses and ranks fit best. Both are the closest of the
 * existing ones: a guess, never a verdict (docs/architecture/computer.md, Reading a player).
 */
import { applyMove, BOT_CHARACTERS, createGame } from './game/index.ts'
import type { BotCharacter, BotLevel, GameConfig, Move, PlayerId } from './game/index.ts'
import { BOT_LEVELS } from './game/index.ts'
import { crowdValue, potentialOf } from './game/bot-many.ts'
import { cellValue, TASTES, windowsOf } from './game/bot-value.ts'
import { hasCell, cellCount } from './game/outline.ts'
import { nearby, winningCells } from './game/tactics.ts'
import { PLAY_STYLE_MODEL } from './play-style-model.ts'
import type { PlayStyleModel } from './play-style-model.ts'

/** A finished game as the device keeps it: the config, the moves, and which seat was this player. */
export interface RecordedGame {
  readonly config: GameConfig
  readonly moves: readonly Move[]
  readonly seat: PlayerId
}

/** What is read: the closest character (none on a small field), the closest level, and the games. */
export interface PlayStyle {
  readonly character: BotCharacter | null
  readonly level: BotLevel
  readonly games: number
}

/** The device keeps this many games, newest first. */
export const MAX_GAMES = 8
/** Fewer games than this are not read. */
export const MIN_GAMES = 3
/** Fewer games than this are marked as preliminary ("voorlopig"). */
export const SURE_GAMES = MAX_GAMES
/** A field of this many cells or fewer has no characters: only the level is read there. */
const SMALL_FIELD = 9
/** How many own moves a game needs to count: five, three on a small field. */
const MIN_MOVES = 5
const MIN_MOVES_SMALL = 3

/** Per game and per taste: how often the chosen cell was the best, second, third or lower. */
export interface GameFeatures {
  readonly small: boolean
  readonly winOpportunities: number
  readonly winMisses: number
  readonly blockOpportunities: number
  readonly blockMisses: number
  /** `ranks[taste][bucket]`, tastes in the order of `BOT_CHARACTERS`; bucket 3 is "third or lower". */
  readonly ranks: readonly (readonly number[])[]
  /** The log-likelihood of the ranks under each taste with fixed rates, for a first guess. */
  readonly rough: readonly number[]
}

/** The item at `index` of a list that is known to have one: tables and replays are built that way. */
export function at<T>(list: readonly T[], index: number): T {
  const item = list[index]
  if (item === undefined) throw new RangeError(`No item at ${index}`)
  return item
}

const isSmall = (config: GameConfig): boolean => cellCount(config) <= SMALL_FIELD

/** How many moves of `seat` the game has. */
function ownMoves(moves: readonly Move[], seat: PlayerId): number {
  return moves.filter((move) => move.player === seat).length
}

/**
 * Whether a game can be read: plain marks only (the characters know nothing of tools or helpers),
 * the seat is a player, and the player made enough moves.
 */
export function countsForStyle({ config, moves, seat }: RecordedGame): boolean {
  if (config.tools === true || (config.helpers?.length ?? 0) > 0) return false
  if (!config.players.includes(seat)) return false
  return ownMoves(moves, seat) >= (isSmall(config) ? MIN_MOVES_SMALL : MIN_MOVES)
}

/** The chances of the first guess for a rank: best, second, third, and any of the others. */
const ROUGH = [0.55, 0.15, 0.08] as const
const ROUGH_REST = 0.22

/** The features of one game, or null when it doesn't replay. */
export function featuresOf({ config, moves, seat }: RecordedGame): GameFeatures | null {
  const { width, players } = config
  const windows = windowsOf(config)
  const tastes = BOT_CHARACTERS.map((character) => TASTES[character])
  const ranks = BOT_CHARACTERS.map(() => [0, 0, 0, 0])
  const rough = BOT_CHARACTERS.map(() => 0)
  let winOpportunities = 0
  let winMisses = 0
  let blockOpportunities = 0
  let blockMisses = 0
  let state = createGame(config)
  const turn = players.indexOf(seat)
  const others = [...players.slice(turn + 1), ...players.slice(0, turn)]
  for (const move of moves) {
    if (move.player === seat && state.status.kind === 'playing') {
      const index = move.y * width + move.x
      const mine = winningCells(state, seat).map((cell) => cell.y * width + cell.x)
      let theirs: number[] = []
      for (const other of others) {
        theirs = winningCells(state, other).map((cell) => cell.y * width + cell.x)
        if (theirs.length > 0) break
      }
      if (mine.length > 0) {
        winOpportunities++
        if (!mine.includes(index)) winMisses++
      } else if (theirs.length > 0) {
        blockOpportunities++
        if (!theirs.includes(index)) blockMisses++
      } else {
        let near = nearby(state).map((cell) => cell.y * width + cell.x)
        if (near.length === 0) {
          near = state.cells.flatMap((mark, i) =>
            mark === null && hasCell(config, i % width, Math.floor(i / width)) ? [i] : [],
          )
        }
        if (near.length > 1) {
          const potential = players.length > 2 ? potentialOf(state, windows) : null
          const off = !near.includes(index)
          tastes.forEach((taste, t) => {
            const value = (cell: number) =>
              potential === null
                ? cellValue(state, windows, cell, seat, taste)
                : crowdValue(state, windows, potential, cell, seat, taste)
            let rank = 3
            if (!off) {
              const chosen = value(index)
              rank = 0
              for (const cell of near) if (value(cell) > chosen * (1 + 1e-9) + 1e-9) rank++
            }
            const bucket = Math.min(rank, 3)
            at(ranks, t)[bucket] = at(at(ranks, t), bucket) + 1
            rough[t] =
              at(rough, t) + Math.log(bucket < 3 ? at(ROUGH, bucket) : ROUGH_REST / near.length)
          })
        }
      }
    }
    const result = applyMove(state, move)
    if (!result.ok) return null
    state = result.state
  }
  return {
    small: isSmall(config),
    winOpportunities,
    winMisses,
    blockOpportunities,
    blockMisses,
    ranks,
    rough,
  }
}

const argmax = (values: readonly number[]): number => values.indexOf(Math.max(...values))
const clampedLog = (p: number): number => Math.log(Math.min(Math.max(p, 1e-4), 1 - 1e-4))

/** The level that fits the misses and ranks of these games best, with `taste` as the character. */
function levelOf(features: readonly GameFeatures[], taste: number, model: PlayStyleModel): number {
  const scores = BOT_LEVELS.map((_, level) => {
    let score = 0
    for (const game of features) {
      const rates = at((game.small ? model.small : model.big).levels, level)
      score +=
        game.winMisses * clampedLog(rates.winMiss) +
        (game.winOpportunities - game.winMisses) * clampedLog(1 - rates.winMiss) +
        game.blockMisses * clampedLog(rates.blockMiss) +
        (game.blockOpportunities - game.blockMisses) * clampedLog(1 - rates.blockMiss)
      const ranks = at(game.ranks, game.small ? 0 : taste)
      ranks.forEach((count, bucket) => {
        score += count * Math.log(at(rates.ranks, bucket))
      })
    }
    return score
  })
  return argmax(scores)
}

/** The character whose ranking of the cells explains the choices best, when the level is `level`. */
function characterOf(
  features: readonly GameFeatures[],
  level: number,
  model: PlayStyleModel,
): number {
  const scores = BOT_CHARACTERS.map((_, character) => {
    let score = 0
    for (const game of features) {
      if (game.small) continue
      game.ranks.forEach((ranks, taste) => {
        ranks.forEach((count, bucket) => {
          score += count * at(at(at(at(model.big.characters, level), character), taste), bucket)
        })
      })
    }
    return score
  })
  return argmax(scores)
}

/**
 * How a person plays, from their games, newest first: the first `MAX_GAMES` that count are read.
 * Null with fewer than `MIN_GAMES` of them. `model` is the trained table; tests may pass another.
 */
export function readPlayStyle(
  games: readonly RecordedGame[],
  model: PlayStyleModel = PLAY_STYLE_MODEL,
): PlayStyle | null {
  const features = games
    .filter(countsForStyle)
    .slice(0, MAX_GAMES)
    .flatMap((game) => featuresOf(game) ?? [])
  if (features.length < MIN_GAMES) return null
  const big = features.filter((game) => !game.small)
  let character: number | null = null
  let level: number
  if (big.length === 0) {
    level = levelOf(features, 0, model)
  } else {
    // A first guess of the character with fixed rates, then the level with it, then both again.
    const rough = argmax(
      BOT_CHARACTERS.map((_, taste) => big.reduce((sum, game) => sum + at(game.rough, taste), 0)),
    )
    const first = levelOf(features, rough, model)
    character = characterOf(big, first, model)
    level = levelOf(features, character, model)
  }
  return {
    character: character === null ? null : at(BOT_CHARACTERS, character),
    level: at(BOT_LEVELS, level),
    games: features.length,
  }
}
