/**
 * The games of `node scripts/bot-games.ts --teams`: a battle of a world with squires, played by
 * computers with the engine's helpers (`GameConfig.helpers`, `mover`) and the way a squire plays
 * (`helperBot` of the rules of a world), so the numbers are those of the real game. The results are
 * in docs/architecture/computer.md, "Teams".
 *
 * A battle is the attacker against the country it attacks, the attacker first as in a world. The
 * attacker is a `medium balanced` bot standing in for a person at the level the row says (a person
 * has no character); the defender is a country of the Europe map at the row's level, so the
 * characters are the family's table (`COUNTRIES_BY_CHARACTER`), moving round from game to game. A
 * helper is also a country of the map: the attacker's plays as itself (a person leads), the
 * defender's with its leader's character (a bot country leads), both with their own level.
 */
import { applyMove, chooseMove, createGame, mover, Solver } from '../shared/game/index.ts'
import type { Bot, BotLevel, GameConfig, Random } from '../shared/game/index.ts'
import { EUROPE } from '../shared/world/europe.ts'
import { helperBot } from '../shared/world/rules.ts'
import type { CountryCode, WorldMap } from '../shared/world/rules.ts'

/** The same numbers for the same seed (mulberry32, as in `bot.test.ts`). */
export function seeded(seed: number): Random {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * How long a move takes, in milliseconds. A slow move is timed twice more, and the fastest counts:
 * a pause of the garbage collector or of the computer is not the time the move takes.
 */
export function timedMove(
  choose: (random: Random) => ReturnType<typeof chooseMove>,
  random: Random,
): { readonly cell: ReturnType<typeof chooseMove>; readonly took: number } {
  const start = performance.now()
  const cell = choose(random)
  let took = performance.now() - start
  for (let again = 0; again < 2 && took > 1; again++) {
    const restart = performance.now()
    choose(() => 0.5)
    took = Math.min(took, performance.now() - restart)
  }
  return { cell, took }
}

/** The field of a world's battle by default (`DEFAULT_WORLD_FIELD`). */
export const BATTLE_FIELD = { width: 7, height: 7, winLength: 5 } as const

export const LEVELS = ['easy', 'medium', 'hard'] as const

/** The attacker is the first shape, the defender the second; a battle has these two sides. */
const ATTACKER = 'cross'
const DEFENDER = 'circle'

/** What a row measures: the levels of the two leaders, and the level of each side's helper. */
export interface TeamRow {
  readonly name: string
  /** The level of the bot that stands in for the attacking person. */
  readonly attacker: BotLevel
  /** The level of the attacked country. */
  readonly defender: BotLevel
  /** The level of the attacker's squire, or null when it has none. */
  readonly attackerHelper: BotLevel | null
  /** The level of the squire that helps the defender, or null. */
  readonly defenderHelper: BotLevel | null
  /** `table`: the characters of the family's table; `balanced`: everyone plays `balanced`. */
  readonly characters: 'table' | 'balanced'
  /** `alternate`: the attacker starts every other game, as in the first measurement. */
  readonly starts: 'attacker' | 'alternate'
}

export interface TeamOutcome {
  readonly winner: 'attacker' | 'defender' | null
  readonly moves: number
  /** The slowest move, in milliseconds. */
  readonly slowest: number
  /** How many of the marks were a helper's. */
  readonly helperMoves: number
}

/** The countries of a map at a level, in the order of their codes: the same list every time. */
function countriesAt(map: WorldMap, level: BotLevel): readonly CountryCode[] {
  return map
    .filter((country) => country.level === level)
    .map(({ code }) => code)
    .toSorted()
}

/** A country of that level for this game: the countries take turns, so every one plays. */
function pick(
  map: WorldMap,
  level: BotLevel,
  game: number,
  not: readonly CountryCode[],
): CountryCode {
  const all = countriesAt(map, level).filter((code) => !not.includes(code))
  const code = all[game % all.length]
  if (code === undefined) throw new Error(`no country at ${level}`)
  return code
}

interface Controllers {
  readonly attacker: Bot
  readonly defender: Bot
  readonly attackerHelper: Bot | null
  readonly defenderHelper: Bot | null
}

/** The bots of a game: who sits where, from the countries the game picks. */
function controllers(row: TeamRow, game: number, map: WorldMap): Controllers {
  const balanced = (level: BotLevel): Bot => ({ level, character: 'balanced' })
  if (row.characters === 'balanced') {
    return {
      attacker: balanced(row.attacker),
      defender: balanced(row.defender),
      attackerHelper: row.attackerHelper === null ? null : balanced(row.attackerHelper),
      defenderHelper: row.defenderHelper === null ? null : balanced(row.defenderHelper),
    }
  }
  const leader = pick(map, row.defender, game, [])
  const helperOf = (level: BotLevel | null, leaderCode: CountryCode | null, offset: number) => {
    if (level === null) return null
    const code = pick(map, level, game + offset, [leader])
    return helperBot(map, code, leaderCode)
  }
  const defender = helperBot(map, leader, leader)
  if (defender === null) throw new Error('no such country')
  return {
    attacker: balanced(row.attacker),
    defender,
    // A person leads: the squire plays with its own country's character.
    attackerHelper: helperOf(row.attackerHelper, null, 3),
    // A bot country leads: the squire plays with the leader's character.
    defenderHelper: helperOf(row.defenderHelper, leader, 7),
  }
}

/**
 * One battle: the game, the seat and the countries all follow from the number of the game, so it is
 * the same every time. `field` is the battle's field, and a test plays a smaller one.
 */
export function playTeamGame(
  row: TeamRow,
  game: number,
  field: Pick<GameConfig, 'width' | 'height' | 'winLength'> = BATTLE_FIELD,
  map: WorldMap = EUROPE,
): TeamOutcome {
  const random = seeded(game * 104729 + field.width * 7919)
  const bots = controllers(row, game, map)
  const attackerStarts = row.starts === 'attacker' || game % 2 === 0
  const helpers = [
    ...(row.attackerHelper === null ? [] : [ATTACKER]),
    ...(row.defenderHelper === null ? [] : [DEFENDER]),
  ]
  const config: GameConfig = {
    ...field,
    players: attackerStarts ? [ATTACKER, DEFENDER] : [DEFENDER, ATTACKER],
    ...(helpers.length === 0 ? {} : { helpers }),
  }
  let state = createGame(config)
  const solver = new Solver(config, 0)
  let slowest = 0
  let helperMoves = 0
  for (;;) {
    const seat = mover(state)
    if (seat === null) break
    const attacking = seat.side === ATTACKER
    const bot = seat.helper
      ? attacking
        ? bots.attackerHelper
        : bots.defenderHelper
      : attacking
        ? bots.attacker
        : bots.defender
    if (bot === null) throw new Error('a helper that the row does not have')
    const { cell, took } = timedMove(
      (chance) => chooseMove(state, seat.side, bot, chance, { solver }),
      random,
    )
    slowest = Math.max(slowest, took)
    if (cell === null) throw new Error('no move')
    if (seat.helper) helperMoves++
    const result = applyMove(state, {
      player: seat.side,
      ...cell,
      ...(seat.helper ? { helper: true as const } : {}),
    })
    if (!result.ok) throw new Error(`refused: ${result.error}`)
    state = result.state
  }
  const winner =
    state.status.kind === 'won'
      ? state.status.winner === ATTACKER
        ? 'attacker'
        : 'defender'
      : null
  return { winner, moves: state.moveCount, slowest, helperMoves }
}

function row(
  attacker: BotLevel,
  defender: BotLevel,
  attackerHelper: BotLevel | null,
  defenderHelper: BotLevel | null,
  options: Partial<Pick<TeamRow, 'characters' | 'starts'>> = {},
): TeamRow {
  const help = (level: BotLevel | null, who: string): string | null =>
    level === null ? null : `${who} helped by ${level}`
  const helped = [help(attackerHelper, 'attacker'), help(defenderHelper, 'defender')].filter(
    (text) => text !== null,
  )
  const { characters = 'table', starts = 'attacker' } = options
  const how = characters === 'balanced' ? ' (everyone balanced, alternating start)' : ''
  return {
    name: `${attacker} against ${defender}, ${helped.length === 0 ? 'alone' : helped.join(' and ')}${how}`,
    attacker,
    defender,
    attackerHelper,
    defenderHelper,
    characters,
    starts,
  }
}

/**
 * The rows of the measurement, once each:
 * - the one against one of computer.md, everyone `balanced` and the starter alternating, to see the
 *   harness give the numbers there;
 * - every pair of leaders' levels, alone and with a `medium` helper for the attacker, for the
 *   defender and for both;
 * - on the pairs that matter (medium against medium, hard against medium, medium against easy)
 *   every level of a helper on either side.
 */
export function teamRows(): TeamRow[] {
  const all = new Map<string, TeamRow>()
  const add = (next: TeamRow) => all.set(next.name, next)
  for (const [attacker, defender] of [
    ['medium', 'medium'],
    ['hard', 'medium'],
    ['hard', 'hard'],
    ['medium', 'easy'],
  ] as const) {
    add(row(attacker, defender, null, null, { characters: 'balanced', starts: 'alternate' }))
  }
  for (const attacker of LEVELS) {
    for (const defender of LEVELS) {
      add(row(attacker, defender, null, null))
      add(row(attacker, defender, 'medium', null))
      add(row(attacker, defender, null, 'medium'))
      add(row(attacker, defender, 'medium', 'medium'))
    }
  }
  for (const [attacker, defender] of [
    ['medium', 'medium'],
    ['hard', 'medium'],
    ['medium', 'easy'],
  ] as const) {
    for (const level of LEVELS) {
      add(row(attacker, defender, level, null))
      add(row(attacker, defender, null, level))
      for (const other of LEVELS) add(row(attacker, defender, level, other))
    }
  }
  return [...all.values()]
}
