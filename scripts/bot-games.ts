/**
 * Plays whole games of computers against each other and prints how they end: `node
 * scripts/bot-games.ts` prints, for each field, number of players and levels, the share of games
 * won and drawn, the average length and who won; `--games 20` plays fewer games a row, `--only
 * 15x15` only the rows whose name has that text in it. The results are in
 * docs/architecture/computer.md, "What it was measured against". `--teams` plays the battles of a
 * world with squires instead (bot-teams.ts, "Teams" there), 200 games a row unless `--games` says
 * otherwise. `--tools` plays 7 × 7 and 15 × 15 with and without the eraser and the bomb, and twelve
 * players on 19 × 19 for the time a move takes ("Tools" there). `--advice` plays an attacker of each
 * character against a defender of each, for the nine pairs of levels, on 7 × 7 with five in a row
 * (`--only 15x15` on 15 × 15, `medium` only), 400 games a row unless `--games` says otherwise
 * ("Which character against which" there).
 *
 * The games are the same every time: every game has its own seed, and the seats and characters move
 * round one place each game, so no seat or character is favoured. The time a move takes is measured
 * on the games with three players or more, and depends on the machine.
 */
import { cpus } from 'node:os'
import { parseArgs } from 'node:util'
import { applyMove, BOT_CHARACTERS, chooseMove, createGame, Solver } from '../shared/game/index.ts'
import type { Bot, BotLevel, GameConfig, GameState } from '../shared/game/index.ts'
import { adviceRows, clearly, LEVEL_PAIRS, playAdviceGame, wilson } from './bot-advice.ts'
import { playTeamGame, seeded, teamRows, timedMove } from './bot-teams.ts'

const PLAYERS = [
  'cross',
  'circle',
  'square',
  'diamond',
  'star',
  'plus',
  'heart',
  'moon',
  'triangle',
  'drop',
  'cloud',
  'sun',
]

interface Field {
  readonly name: string
  readonly width: number
  readonly height: number
  readonly winLength: number
}

const FIELDS = {
  small: { name: '7 × 7, five', width: 7, height: 7, winLength: 5 },
  big: { name: '15 × 15, five', width: 15, height: 15, winLength: 5 },
  biggest: { name: '19 × 19, five', width: 19, height: 19, winLength: 5 },
  long: { name: '19 × 19, nine', width: 19, height: 19, winLength: 9 },
} as const satisfies Record<string, Field>

/** A seat at the table: the computer that sits there, and the name its wins are counted under. */
interface Seat {
  readonly bot: Bot
  readonly name: string
}

interface Row {
  readonly name: string
  readonly field: Field
  readonly seats: readonly Seat[]
  /** Whether the characters move round too, or stay with their seat. */
  readonly characters: boolean
  /** Whether the game is played with the eraser and the bomb. */
  readonly tools?: true
}

/** Everyone at one level, with the characters in turn. */
function everyone(level: BotLevel, count: number): Seat[] {
  return Array.from({ length: count }, () => ({
    bot: { level, character: 'balanced' },
    name: level,
  }))
}

function rows(): Row[] {
  const all: Row[] = []
  for (const field of [FIELDS.big, FIELDS.biggest]) {
    for (const count of [3, 4]) {
      for (const level of ['medium', 'hard'] as const) {
        all.push({
          name: `${count.toString()} ${level}`,
          field,
          seats: everyone(level, count),
          characters: true,
        })
      }
    }
  }
  for (const level of ['medium', 'hard'] as const) {
    all.push({
      name: `3 ${level}`,
      field: FIELDS.small,
      seats: everyone(level, 3),
      characters: true,
    })
  }
  all.push({
    name: 'person and 2 medium',
    field: FIELDS.big,
    seats: [
      { bot: { level: 'medium', character: 'balanced' }, name: 'person' },
      { bot: { level: 'medium', character: 'balanced' }, name: 'medium' },
      { bot: { level: 'medium', character: 'defender' }, name: 'medium' },
    ],
    characters: false,
  })
  all.push({
    name: 'hard, medium and easy',
    field: FIELDS.big,
    seats: (['hard', 'medium', 'easy'] as const).map((level) => ({
      bot: { level, character: 'balanced' },
      name: level,
    })),
    characters: true,
  })
  for (const count of [3, 4, 8]) {
    all.push({
      name: `${count.toString()} easy`,
      field: FIELDS.big,
      seats: everyone('easy', count),
      characters: true,
    })
  }
  // The most players and the longest rows, for the time a move takes.
  for (const level of ['easy', 'medium', 'hard'] as const) {
    for (const count of [5, 6, 7, 8]) {
      all.push({
        name: `${count.toString()} ${level}`,
        field: FIELDS.biggest,
        seats: everyone(level, count),
        characters: true,
      })
    }
    all.push({
      name: `8 ${level}`,
      field: FIELDS.long,
      seats: everyone(level, 8),
      characters: true,
    })
  }
  return all
}

/** The rows of `--tools`: every one without and with the eraser and the bomb. */
function toolRows(): Row[] {
  const table: Omit<Row, 'tools'>[] = []
  for (const field of [FIELDS.small, FIELDS.big]) {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      table.push({ name: `2 ${level}`, field, seats: everyone(level, 2), characters: true })
    }
    table.push({
      name: 'medium and easy',
      field,
      seats: (['medium', 'easy'] as const).map((level) => ({
        bot: { level, character: 'balanced' },
        name: level,
      })),
      characters: true,
    })
    table.push({ name: '3 medium', field, seats: everyone('medium', 3), characters: true })
  }
  for (const level of ['easy', 'medium', 'hard'] as const) {
    table.push({
      name: `12 ${level}`,
      field: FIELDS.biggest,
      seats: Array.from({ length: 12 }, () => ({
        bot: { level, character: 'balanced' },
        name: level,
      })),
      characters: true,
    })
  }
  return table.flatMap((row) => [row, { ...row, tools: true }])
}

interface Outcome {
  readonly winner: string | null
  readonly moves: number
  readonly slowest: number
  readonly erases: number
  readonly bombs: number
}

/** One game: seat `i` of the row sits at place `(i + game) % n`, and so does its character. */
function play(row: Row, game: number): Outcome {
  const count = row.seats.length
  const random = seeded(game * 104729 + count * 7919 + row.field.width)
  const at = (place: number): Seat => {
    const seat = row.seats[(place + game) % count]
    if (seat === undefined) throw new Error('no seat')
    if (!row.characters) return seat
    const character = BOT_CHARACTERS[(place + game) % BOT_CHARACTERS.length] ?? 'balanced'
    return { ...seat, bot: { ...seat.bot, character } }
  }
  const config: GameConfig = {
    ...row.field,
    players: PLAYERS.slice(0, count),
    ...(row.tools === true ? { tools: true } : {}),
  }
  let state: GameState = createGame(config)
  const solver = new Solver(config, 0)
  let slowest = 0
  while (state.status.kind === 'playing') {
    const player = state.status.next
    const seat = at(config.players.indexOf(player))
    const { cell, took } = timedMove(
      (chance) => chooseMove(state, player, seat.bot, chance, { solver }),
      random,
    )
    slowest = Math.max(slowest, took)
    if (cell === null) throw new Error('no move')
    const result = applyMove(state, { player, ...cell })
    if (!result.ok) throw new Error(`refused: ${result.error}`)
    state = result.state
  }
  const winner =
    state.status.kind === 'won' ? at(config.players.indexOf(state.status.winner)).name : null
  const used = (tool: string) => state.moves.filter(({ kind }) => kind === tool).length
  return { winner, moves: state.moveCount, slowest, erases: used('erase'), bombs: used('bomb') }
}

/** A name without spaces, with x for ×, in small letters: `15x15` finds "15 × 15". */
function plain(text: string): string {
  return text.replace(/\s/g, '').replaceAll('×', 'x').toLowerCase()
}

function percent(part: number, whole: number): string {
  return `${Math.round((100 * part) / whole).toString()} %`
}

const { values } = parseArgs({
  options: {
    games: { type: 'string' },
    only: { type: 'string', default: '' },
    teams: { type: 'boolean', default: false },
    tools: { type: 'boolean', default: false },
    advice: { type: 'boolean', default: false },
  },
})
const games = Number(values.games ?? (values.teams ? '200' : values.advice ? '400' : '100'))
console.log(
  `Node ${process.version}, ${cpus()[0]?.model ?? 'unknown machine'}, ${games.toString()} games a row`,
)
console.log()
if (values.advice) {
  printAdvice()
} else if (values.teams) {
  printTeams()
} else {
  printRows(values.tools ? toolRows() : rows())
}

/**
 * Which attacker character does well against which defender: per pair of levels and defender
 * character a table of the five attackers, with the 95 % interval of the share of wins and which
 * attackers lie clearly above or below all the others.
 */
function printAdvice(): void {
  const big = plain(values.only).includes('15x15')
  const field = big
    ? { width: 15, height: 15, winLength: 5 }
    : { width: 7, height: 7, winLength: 5 }
  const pairs = big
    ? LEVEL_PAIRS.filter((pair) => pair.attacker === 'medium' && pair.defender === 'medium')
    : LEVEL_PAIRS
  const [warmUp] = adviceRows('easy', 'easy')
  if (warmUp !== undefined) playAdviceGame(warmUp, 0, field)
  console.log(
    `Field ${field.width.toString()} × ${field.height.toString()}, ${field.winLength.toString()} in a row, attacker first; wins – losses – draws of the attacker, and the 95 % interval of its share of wins`,
  )
  console.log()
  console.log(
    '| Levels (attacker – defender) | Defender | Attacker | Won – lost – drawn | Wins 95 % | Clearly |',
  )
  console.log('| --- | --- | --- | --- | --- | --- |')
  for (const { attacker, defender } of pairs) {
    const rows = adviceRows(attacker, defender)
    const groups = BOT_CHARACTERS.length
    // Over all five defenders, per attacker character: the rows that tell most (5 × `games`).
    const pooled = BOT_CHARACTERS.map(() => ({ won: 0, lost: 0, drawn: 0 }))
    for (let group = 0; group < rows.length / groups; group++) {
      const members = rows.slice(group * groups, (group + 1) * groups)
      const counts = members.map((row) => {
        const tally = { won: 0, lost: 0, drawn: 0 }
        for (let game = 0; game < games; game++) tally[playAdviceGame(row, game, field)]++
        return tally
      })
      const { up, down } = clearly(
        counts.map(({ won }) => won),
        games,
      )
      members.forEach((row, index) => {
        const tally = counts[index]
        if (tally === undefined) return
        const sum = pooled[index]
        if (sum !== undefined) {
          sum.won += tally.won
          sum.lost += tally.lost
          sum.drawn += tally.drawn
        }
        const [low, high] = wilson(tally.won, games)
        const mark = up.includes(index) ? 'more' : down.includes(index) ? 'less' : ''
        console.log(
          `| ${attacker} – ${defender} | ${row.defender.character} | ${row.attacker.character} | ${tally.won.toString()} – ${tally.lost.toString()} – ${tally.drawn.toString()} | ${Math.round(100 * low).toString()}–${Math.round(100 * high).toString()} % | ${mark} |`,
        )
      })
    }
    const total = games * groups
    const { up, down } = clearly(
      pooled.map(({ won }) => won),
      total,
    )
    pooled.forEach((tally, index) => {
      const [low, high] = wilson(tally.won, total)
      const mark = up.includes(index) ? 'more' : down.includes(index) ? 'less' : ''
      console.log(
        `| ${attacker} – ${defender} | all five | ${BOT_CHARACTERS[index] ?? ''} | ${tally.won.toString()} – ${tally.lost.toString()} – ${tally.drawn.toString()} | ${(100 * low).toFixed(1)}–${(100 * high).toFixed(1)} % | ${mark} |`,
      )
    })
  }
}

/** The battles with squires: the attacker's wins, losses and draws, row by row. */
function printTeams(): void {
  const [warmUp] = teamRows()
  if (warmUp !== undefined) playTeamGame(warmUp, 0)
  console.log('| Battle on 7 × 7, five | Attacker won – lost – drawn | Moves | Slowest move |')
  console.log('| --- | --- | --- | --- |')
  for (const row of teamRows()) {
    if (!plain(row.name).includes(plain(values.only))) continue
    let won = 0
    let lost = 0
    let moves = 0
    let slowest = 0
    for (let game = 0; game < games; game++) {
      const outcome = playTeamGame(row, game)
      moves += outcome.moves
      slowest = Math.max(slowest, outcome.slowest)
      if (outcome.winner === 'attacker') won++
      if (outcome.winner === 'defender') lost++
    }
    console.log(
      `| ${row.name} | ${won.toString()} – ${lost.toString()} – ${(games - won - lost).toString()} | ${Math.round(moves / games).toString()} | ${slowest.toFixed(1)} ms |`,
    )
  }
}

function printRows(all: readonly Row[]): void {
  // A first game, so that the times are not those of code that is still being compiled.
  const [warmUp] = all
  if (warmUp !== undefined) play(warmUp, 0)
  // With `--tools` there are columns for the tool moves a game.
  const extra = (cells: string[]): string => (values.tools ? `${cells.join(' | ')} | ` : '')
  console.log(
    `| Field | Players | ${extra(['Tools'])}Won | Drawn | Moves | Wins | ${extra(['Erasers', 'Bombs'])}Slowest move |`,
  )
  console.log(`|${' --- |'.repeat(values.tools ? 10 : 7)}`)
  for (const row of all) {
    const tools = row.tools === true ? 'with tools' : 'without'
    if (!plain(`${row.field.name} ${row.name} ${tools}`).includes(plain(values.only))) continue
    const wins = new Map<string, number>()
    let won = 0
    let moves = 0
    let slowest = 0
    let erases = 0
    let bombs = 0
    for (let game = 0; game < games; game++) {
      const outcome = play(row, game)
      moves += outcome.moves
      slowest = Math.max(slowest, outcome.slowest)
      erases += outcome.erases
      bombs += outcome.bombs
      if (outcome.winner === null) continue
      won++
      wins.set(outcome.winner, (wins.get(outcome.winner) ?? 0) + 1)
    }
    const names = [...new Set(row.seats.map(({ name }) => name))]
    const byName =
      names.length > 1
        ? names.map((name) => `${name} ${(wins.get(name) ?? 0).toString()}`).join(', ')
        : ''
    console.log(
      `| ${row.field.name} | ${row.name} | ${extra([tools])}${percent(won, games)} | ${percent(games - won, games)} | ${Math.round(moves / games).toString()} | ${byName} | ${extra([(erases / games).toFixed(1), (bombs / games).toFixed(1)])}${slowest.toFixed(1)} ms |`,
    )
  }
}
