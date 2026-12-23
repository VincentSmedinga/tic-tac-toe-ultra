/**
 * Makes `shared/play-style-model.ts`: the tables that `readPlayStyle` (shared/play-style.ts) reads a
 * player with. `node scripts/play-style-train.ts` plays bots of every character and level against
 * random opponents (7 × 7 and 15 × 15 with two players, 15 × 15 with three, and 3 × 3), counts what
 * `featuresOf` sees in their games, writes the tables from seed 1 and tells how often the reader
 * names the right character and level on the games of seed 2, eight games a reading
 * (docs/architecture/computer.md, Reading a player). `--games 40` is the number of games a bot plays
 * per field and seed; `--no-write` only measures. The games are the same every time.
 */
import { execFileSync, spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import {
  applyMove,
  BOT_CHARACTERS,
  BOT_LEVELS,
  chooseMove,
  createGame,
  Solver,
} from '../shared/game/index.ts'
import type { Bot, GameConfig, Move } from '../shared/game/index.ts'
import { at, countsForStyle, featuresOf, readPlayStyle } from '../shared/play-style.ts'
import type { GameFeatures, RecordedGame } from '../shared/play-style.ts'
import { seeded } from './bot-teams.ts'

const SHAPES = ['cross', 'circle', 'square', 'diamond'] as const
const FIELDS = [
  { key: 'f3', width: 3, height: 3, winLength: 3, players: 2 },
  { key: 'f7', width: 7, height: 7, winLength: 5, players: 2 },
  { key: 'f15', width: 15, height: 15, winLength: 5, players: 2 },
  { key: 'f15-3', width: 15, height: 15, winLength: 5, players: 3 },
] as const
const OUT = new URL('../shared/play-style-model.ts', import.meta.url)

interface Job {
  readonly field: (typeof FIELDS)[number]
  readonly seed: number
  readonly bot: Bot
  readonly games: number
}

/** A game of one bot against random opponents, from its seat's point of view. */
function playGame(job: Job, game: number): RecordedGame & { subject: Bot; field: string } {
  const { field, bot, seed } = job
  const small = field.width * field.height <= 9
  const config: GameConfig = {
    width: field.width,
    height: field.height,
    winLength: field.winLength,
    players: SHAPES.slice(0, field.players),
  }
  const index = BOT_CHARACTERS.indexOf(bot.character) * 3 + BOT_LEVELS.indexOf(bot.level)
  const random = seeded(seed * 1_000_003 + game * 104_729 + index * 7919 + field.width)
  const seat = game % field.players
  const bots: Bot[] = config.players.map((_, place) =>
    place === seat
      ? bot
      : {
          character: small
            ? 'balanced'
            : at(BOT_CHARACTERS, Math.floor(random() * BOT_CHARACTERS.length)),
          level: at(BOT_LEVELS, Math.floor(random() * BOT_LEVELS.length)),
        },
  )
  const solver = new Solver(config, 0)
  let state = createGame(config)
  while (state.status.kind === 'playing') {
    const player = state.status.next
    const cell = chooseMove(state, player, at(bots, config.players.indexOf(player)), random, {
      solver,
    })
    if (cell === null) throw new Error('no move')
    const result = applyMove(state, { player, ...cell })
    if (!result.ok) throw new Error(result.error)
    state = result.state
  }
  const moves: Move[] = state.moves.map(({ player, x, y }) => ({ player, x, y }))
  return { config, moves, seat: at(config.players, seat), subject: bot, field: field.key }
}

interface Row {
  readonly field: string
  readonly subject: Bot
  readonly seed: number
  readonly features: GameFeatures
  readonly game: RecordedGame
}

function jobsOf(games: number): Job[] {
  const jobs: Job[] = []
  for (const seed of [1, 2]) {
    for (const field of FIELDS) {
      for (const level of BOT_LEVELS) {
        const characters = field.key === 'f3' ? (['balanced'] as const) : BOT_CHARACTERS
        for (const character of characters) {
          jobs.push({ field, seed, bot: { character, level }, games })
        }
      }
    }
  }
  return jobs
}

/** A child plays its share of the jobs and prints one line of JSON per game. */
function child(games: number, shard: number, shards: number): void {
  jobsOf(games).forEach((job, index) => {
    if (index % shards !== shard) return
    for (let game = 0; game < job.games; game++) {
      const played = playGame(job, game)
      const features = featuresOf(played)
      if (features === null) continue
      const { subject, field } = played
      const { config, moves, seat } = played
      console.log(
        JSON.stringify({ field, subject, seed: job.seed, features, game: { config, moves, seat } }),
      )
    }
  })
}

function collect(games: number, shards: number): Promise<Row[]> {
  return new Promise((resolve, reject) => {
    const rows: Row[] = []
    let running = shards
    for (let shard = 0; shard < shards; shard++) {
      const process = spawn(
        'node',
        [
          import.meta.filename,
          '--child',
          `--games=${games}`,
          `--shard=${shard}`,
          `--shards=${shards}`,
        ],
        { stdio: ['ignore', 'pipe', 'inherit'] },
      )
      let buffer = ''
      process.stdout.on('data', (chunk: Buffer) => {
        buffer += chunk.toString()
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) if (line) rows.push(JSON.parse(line) as Row)
      })
      process.on('error', reject)
      process.on('close', (code) => {
        if (code !== 0) reject(new Error(`shard ${shard} stopped with ${code}`))
        else if (--running === 0) resolve(rows)
      })
    }
  })
}

const round = (value: number): number => Math.round(value * 1000) / 1000
const normalise = (counts: readonly number[]): number[] => {
  const total = counts.reduce((a, b) => a + b, 0)
  return counts.map((count) => count / total)
}

const counts = (row: Row): boolean => countsForStyle(row.game)

function tables(rows: readonly Row[]) {
  const levelRates = (selected: readonly Row[], levelIndex: number) => {
    const own = selected.filter((row) => row.subject.level === BOT_LEVELS[levelIndex])
    const sum = (pick: (f: GameFeatures) => number) =>
      own.reduce((total, row) => total + pick(row.features), 0)
    const tasteOf = (row: Row) => BOT_CHARACTERS.indexOf(row.subject.character)
    const ranks = [1, 1, 1, 1]
    for (const row of own)
      at(row.features.ranks, tasteOf(row)).forEach((n, b) => (ranks[b] = at(ranks, b) + n))
    return {
      winMiss: round((sum((f) => f.winMisses) + 1) / (sum((f) => f.winOpportunities) + 2)),
      blockMiss: round((sum((f) => f.blockMisses) + 1) / (sum((f) => f.blockOpportunities) + 2)),
      ranks: normalise(ranks).map(round),
    }
  }
  const usable = rows.filter(counts)
  const small = usable.filter((row) => row.features.small)
  const big = usable.filter((row) => !row.features.small)
  const characters = BOT_LEVELS.map((level) =>
    BOT_CHARACTERS.map((character) => {
      const own = big.filter(
        (row) => row.subject.level === level && row.subject.character === character,
      )
      return BOT_CHARACTERS.map((_, taste) => {
        const total = [1, 1, 1, 1]
        for (const row of own)
          at(row.features.ranks, taste).forEach((n, b) => (total[b] = at(total, b) + n))
        return normalise(total).map((p) => round(Math.log(p)))
      })
    }),
  )
  return {
    small: { levels: BOT_LEVELS.map((_, level) => levelRates(small, level)) },
    big: { levels: BOT_LEVELS.map((_, level) => levelRates(big, level)), characters },
  }
}

function write(model: ReturnType<typeof tables>, games: number): void {
  const text = `/**
 * What \`readPlayStyle\` compares a player's games with: for each level how often a win or a block is
 * missed and where the chosen cell comes in (best, second, third or lower), and for each level and
 * character how each taste ranks the cells that character chose. Made by
 * \`node scripts/play-style-train.ts\` from bots of every character and level (seed 1, ${games} games per
 * bot and field); do not edit it by hand.
 */
export interface LevelRates {
  readonly winMiss: number
  readonly blockMiss: number
  readonly ranks: readonly number[]
}

export interface PlayStyleModel {
  /** A field of nine cells or fewer: only the level is read. */
  readonly small: { readonly levels: readonly LevelRates[] }
  readonly big: {
    readonly levels: readonly LevelRates[]
    /** \`characters[level][character][taste][bucket]\`: the logarithm of the chance of a rank. */
    readonly characters: readonly (readonly (readonly (readonly number[])[])[])[]
  }
}

export const PLAY_STYLE_MODEL: PlayStyleModel = ${JSON.stringify(model)}
`
  writeFileSync(OUT, text)
  execFileSync('pnpm', ['exec', 'prettier', '--write', OUT.pathname], { stdio: 'inherit' })
}

function report(rows: readonly Row[], model: ReturnType<typeof tables>): void {
  const test = rows.filter((row) => row.seed === 2)
  const subjects = new Map<string, Row[]>()
  for (const row of test) {
    const key = `${row.subject.character}/${row.subject.level}/${row.features.small ? 'small' : 'big'}`
    subjects.set(key, [...(subjects.get(key) ?? []), row])
  }
  const random = seeded(7)
  const tally = { n: 0, character: 0, level: 0, near: 0, characters: 0 }
  const byLevel = new Map<string, [number, number]>()
  for (const [key, pool] of subjects) {
    const [character, level, size] = key.split('/')
    const usable = pool.filter((row) => counts(row))
    if (usable.length < 8) continue
    for (let draw = 0; draw < 300; draw++) {
      const order = usable.map((_, index) => index)
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1))
        ;[order[i], order[j]] = [at(order, j), at(order, i)]
      }
      const picked = order.slice(0, 8).map((i) => at(usable, i).game)
      const read = readPlayStyle(picked, model)
      if (read === null) continue
      tally.n++
      if (read.level === level) tally.level++
      if (Math.abs(BOT_LEVELS.indexOf(read.level) - BOT_LEVELS.indexOf(level as never)) <= 1)
        tally.near++
      if (size === 'big') {
        tally.characters++
        const hit = read.character === character
        if (hit) tally.character++
        const seen = byLevel.get(level ?? '') ?? [0, 0]
        byLevel.set(level ?? '', [seen[0] + (hit ? 1 : 0), seen[1] + 1])
      }
    }
  }
  const pct = (a: number, b: number) => `${Math.round((100 * a) / b)} %`
  console.log(`Eight games a reading, seed 2 (${tally.n} readings):`)
  console.log(
    `  level right ${pct(tally.level, tally.n)}, within one step ${pct(tally.near, tally.n)}`,
  )
  console.log(`  character right ${pct(tally.character, tally.characters)} (chance 20 %)`)
  for (const [level, [hit, all]] of byLevel) {
    console.log(`  character at ${level}: ${pct(hit, all)}`)
  }
}

const { values } = parseArgs({
  options: {
    games: { type: 'string', default: '40' },
    child: { type: 'boolean', default: false },
    shard: { type: 'string', default: '0' },
    shards: { type: 'string', default: '8' },
    'no-write': { type: 'boolean', default: false },
  },
})
const games = Number(values.games)
if (values.child) {
  child(games, Number(values.shard), Number(values.shards))
} else {
  const rows = await collect(games, Number(values.shards))
  const model = tables(rows.filter((row) => row.seed === 1))
  if (!values['no-write']) write(model, games)
  report(rows, model)
}
