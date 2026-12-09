import { hasCell, replayGame } from './game/index.ts'
import type { OwnStats, Stats, StoredGame } from './protocol.ts'
import { shapeOfPlayer } from './shapes.ts'
import type { ShapeId } from './shapes.ts'

/** The family lives in the Netherlands: days, weeks and hours are counted there. */
export const TIME_ZONE = 'Europe/Amsterdam'
/** How many weeks the weekly numbers go back, this one included. */
export const WEEKS = 12
/** How many kinds of game get their own numbers and heat maps. */
export const MAX_KINDS = 6

const DAY_MS = 24 * 60 * 60 * 1000
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  hourCycle: 'h23',
  weekday: 'short',
})

/** What the clock on the wall in the Netherlands showed at this moment. */
function wallClock(ms: number): { day: number; weekday: number; hour: number } {
  const parts = Object.fromEntries(clock.formatToParts(ms).map(({ type, value }) => [type, value]))
  const day = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) / DAY_MS
  return { day, weekday: WEEKDAYS.indexOf(parts.weekday ?? ''), hour: Number(parts.hour) }
}

/** The day of this moment on the calendar in the Netherlands, as a number of days since 1970. */
export function dayNumber(ms: number): number {
  return wallClock(ms).day
}

/** The date of a day number (days since 1970), as YYYY-MM-DD. */
function dateOf(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10)
}

/** The day number of the Monday of the week this moment is in. */
function mondayOf(ms: number): number {
  const { day, weekday } = wallClock(ms)
  return day - weekday
}

function spreadOf(values: readonly number[]): Stats['moves'] {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const median =
    sorted.length % 2 === 1
      ? (sorted[middle] ?? 0)
      : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
  return {
    games: sorted.length,
    average: sorted.reduce((sum, value) => sum + value, 0) / sorted.length,
    median,
    shortest: sorted[0] ?? 0,
    longest: sorted.at(-1) ?? 0,
  }
}

interface Outcomes {
  won: number
  drawn: number
}

function tally(into: Outcomes, game: StoredGame): void {
  if (game.result.kind === 'won') into.won++
  else into.drawn++
}

/** What is known of the rooms: how many were made, and how many rounds each room with a game has. */
export interface RoomCounts {
  made: number
  rounds: readonly number[]
}

function roomsOf({ made, rounds }: RoomCounts): Stats['rooms'] {
  const buckets = [0, 0, 0, 0, 0]
  for (const count of rounds) {
    const index = Math.min(count, 5) - 1
    buckets[index] = (buckets[index] ?? 0) + 1
  }
  return {
    // A room that was never noted as made but has games is a room that was made.
    made: Math.max(made, rounds.length),
    played: rounds.length,
    rematches: rounds.filter((count) => count >= 2).length,
    averageRounds:
      rounds.length === 0 ? 0 : rounds.reduce((sum, count) => sum + count, 0) / rounds.length,
    mostRounds: Math.max(0, ...rounds),
    rounds: buckets,
  }
}

/** The players of a game that were bots. */
function botsOf(game: StoredGame): Set<string> {
  return new Set(game.players.flatMap(({ id, ai }) => (ai === undefined ? [] : [id])))
}

/**
 * The shapes the people of a game played, each once. A bot is left out: a shape's numbers are about
 * the people who play it. A player that is no shape (never happens) is left out too.
 */
function shapesOf(game: StoredGame, bots: ReadonlySet<string>): ShapeId[] {
  const shapes = game.config.players.flatMap((player) =>
    bots.has(player) ? [] : (shapeOfPlayer(player) ?? []),
  )
  return [...new Set(shapes)]
}

/**
 * Works out the statistics of finished games. Pure: the same games and the same `now` give the same
 * numbers, so it is tested on a made-up set and can always be rebuilt from the archive. `now` only
 * decides which weeks the weekly numbers show.
 */
export function computeStats(
  games: readonly StoredGame[],
  now: number,
  rooms: RoomCounts = { made: 0, rounds: [] },
): Stats {
  const ordered = [...games].sort(
    (a, b) => a.finishedAt - b.finishedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )

  const total: Outcomes = { won: 0, drawn: 0 }
  const starter = { won: 0, lost: 0, drawn: 0 }
  const thisWeek = mondayOf(now)
  const weeks = Array.from({ length: WEEKS }, (_, index) => ({
    day: thisWeek - (WEEKS - 1 - index) * 7,
    won: 0,
    drawn: 0,
  }))
  const weekdays = Array.from({ length: 7 }, () => 0)
  const hours = Array.from({ length: 24 }, () => 0)
  const shapes = new Map<ShapeId, { games: number } & Outcomes>()
  const pairs = new Map<string, { shapes: [ShapeId, ShapeId]; games: number }>()
  const durations: number[] = []
  const moveCounts: number[] = []
  const kinds = new Map<string, KindTally>()
  const runs = new Map<ShapeId, { current: number }>()
  let fastestWin: Stats['fun']['fastestWin'] = null
  let longestGame: Stats['fun']['longestGame'] = null
  let longestRun: Stats['fun']['longestRun'] = null

  for (const game of ordered) {
    const { config, moves, result } = game
    tally(total, game)
    moveCounts.push(moves.length)

    const wall = wallClock(game.finishedAt)
    const week = weeks.find((candidate) => candidate.day === wall.day - wall.weekday)
    if (week) tally(week, game)
    weekdays[wall.weekday] = (weekdays[wall.weekday] ?? 0) + 1
    hours[wall.hour] = (hours[wall.hour] ?? 0) + 1

    const lasted = game.startedAt === undefined ? null : game.finishedAt - game.startedAt
    if (lasted !== null && lasted >= 0) durations.push(lasted)

    const first = moves[0]?.player
    if (first !== undefined) {
      if (result.kind === 'draw') starter.drawn++
      else if (result.winner === first) starter.won++
      else starter.lost++
    }

    // A game with bots counts in every total; only what names a shape leaves the bots out.
    const bots = botsOf(game)
    const here = shapesOf(game, bots)
    for (const shape of here) {
      const entry = shapes.get(shape) ?? { games: 0, won: 0, drawn: 0 }
      entry.games++
      if (result.kind === 'draw') entry.drawn++
      else if (shapeOfPlayer(result.winner) === shape) entry.won++
      shapes.set(shape, entry)

      // A run of wins counts the games a shape played: a game it sat out neither adds nor breaks.
      const run = runs.get(shape) ?? { current: 0 }
      run.current =
        result.kind === 'won' && shapeOfPlayer(result.winner) === shape ? run.current + 1 : 0
      runs.set(shape, run)
      if (run.current > (longestRun?.wins ?? 0)) longestRun = { shape, wins: run.current }
    }
    for (const [index, a] of here.entries()) {
      for (const b of here.slice(index + 1)) {
        const [one, two] = a < b ? [a, b] : [b, a]
        const pair = pairs.get(`${one}+${two}`) ?? { shapes: [one, two], games: 0 }
        pair.games++
        pairs.set(`${one}+${two}`, pair)
      }
    }

    if (result.kind === 'won' && lasted !== null && lasted >= 0 && !bots.has(result.winner)) {
      const shape = shapeOfPlayer(result.winner)
      const quicker =
        fastestWin === null ||
        lasted < fastestWin.milliseconds ||
        (lasted === fastestWin.milliseconds && moves.length < fastestWin.moves)
      if (shape && quicker) fastestWin = { shape, milliseconds: lasted, moves: moves.length }
    }
    if (longestGame === null || moves.length > longestGame.moves) {
      longestGame = {
        moves: moves.length,
        width: config.width,
        height: config.height,
        ...(config.outline === undefined ? {} : { outline: config.outline }),
      }
    }

    addToKind(kinds, game, first)
  }

  return {
    games: ordered.length,
    won: total.won,
    drawn: total.drawn,
    weeks: weeks.map(({ day, won, drawn }) => ({ start: dateOf(day), won, drawn })),
    duration: spreadOf(durations),
    moves: spreadOf(moveCounts),
    shapes: [...shapes]
      .map(([shape, entry]) => ({ shape, ...entry }))
      .sort((a, b) => b.games - a.games || (a.shape < b.shape ? -1 : 1)),
    starter,
    kinds: [...kinds.values()]
      .sort((a, b) => b.games - a.games || a.key.localeCompare(b.key))
      .slice(0, MAX_KINDS)
      .map(({ key: _key, moves: kindMoves, ...kind }) => ({
        ...kind,
        averageMoves: kindMoves / kind.games,
      })),
    rooms: roomsOf(rooms),
    weekdays,
    hours,
    fun: {
      fastestWin,
      longestGame,
      longestRun,
      favouritePair:
        [...pairs.values()].sort(
          (a, b) => b.games - a.games || a.shapes.join().localeCompare(b.shapes.join()),
        )[0] ?? null,
    },
  }
}

type Kind = Stats['kinds'][number]
/** One kind of game while it is being counted: its numbers, its key, and its moves added up. */
type KindTally = Omit<Kind, 'averageMoves'> & { key: string; moves: number }

function addToKind(kinds: Map<string, KindTally>, game: StoredGame, first: string | undefined) {
  const { width, height, winLength, players, outline } = game.config
  // A pyramid and a rectangle of the same size are not the same game.
  const key = `${width.toString()}x${height.toString()}x${winLength.toString()}x${players.length.toString()}${outline ?? ''}`
  const kind = kinds.get(key) ?? {
    key,
    width,
    height,
    winLength,
    ...(outline === undefined ? {} : { outline }),
    players: players.length,
    games: 0,
    won: 0,
    drawn: 0,
    starter: { won: 0, lost: 0, drawn: 0 },
    moves: 0,
    firstMoves: Array.from({ length: width * height }, () => 0),
    winningCells: Array.from({ length: width * height }, () => 0),
  }
  kinds.set(key, kind)

  kind.games++
  kind.moves += game.moves.length
  tally(kind, game)
  if (first !== undefined) {
    if (game.result.kind === 'draw') kind.starter.drawn++
    else if (game.result.winner === first) kind.starter.won++
    else kind.starter.lost++
  }

  const opening = game.moves[0]
  if (opening && hasCell(game.config, opening.x, opening.y)) {
    const index = opening.y * width + opening.x
    kind.firstMoves[index] = (kind.firstMoves[index] ?? 0) + 1
  }
  if (game.result.kind === 'won') countWinningCells(kind, game)
}

/** Adds the cells of the winning lines of a won game: each cell once, however many lines it is in. */
function countWinningCells(kind: KindTally, game: StoredGame): void {
  let replayed
  try {
    replayed = replayGame(game.config, game.moves)
  } catch {
    return // A config that can't make a game: nothing to count.
  }
  if (!replayed.ok || replayed.state.status.kind !== 'won') return
  const cells = new Set(
    replayed.state.status.lines.flatMap((line) => line.map(({ x, y }) => y * kind.width + x)),
  )
  for (const index of cells) kind.winningCells[index] = (kind.winningCells[index] ?? 0) + 1
}

/** A game of one browser, and which player of it that browser was (null when that isn't known). */
export interface OwnGame {
  game: StoredGame
  player: string | null
}

/** Counts the games of one browser: how many it played, won, lost and drew, and its favourite shape. */
export function computeOwnStats(own: readonly OwnGame[]): OwnStats {
  const stats: OwnStats = {
    games: own.length,
    won: 0,
    lost: 0,
    drawn: 0,
    unknown: 0,
    favourite: null,
  }
  const shapes = new Map<ShapeId, number>()
  for (const { game, player } of own) {
    if (player === null) {
      stats.unknown++
      continue
    }
    if (game.result.kind === 'draw') stats.drawn++
    else if (game.result.winner === player) stats.won++
    else stats.lost++
    const shape = shapeOfPlayer(player)
    if (shape) shapes.set(shape, (shapes.get(shape) ?? 0) + 1)
  }
  const [favourite] = [...shapes].sort(([a, one], [b, two]) => two - one || (a < b ? -1 : 1))
  if (favourite) stats.favourite = { shape: favourite[0], games: favourite[1] }
  return stats
}
