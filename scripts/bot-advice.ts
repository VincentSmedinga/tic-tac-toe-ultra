/**
 * The games of `node scripts/bot-games.ts --advice`: which character of an attacker does well
 * against which character of a defender, on the field of a world, for every pair of levels. The
 * results are in docs/architecture/computer.md, "Which character against which (#269)".
 *
 * A game is one attacker (the first shape, who makes the first move as in a battle) against one
 * defender, each a bot of the row's level and character, with the engine's own `chooseMove`. Every
 * game has its own seed, the same for every row, so two runs print the same numbers.
 */
import { applyMove, BOT_CHARACTERS, chooseMove, createGame, Solver } from '../shared/game/index.ts'
import type { BotCharacter, BotLevel, GameConfig, GameState } from '../shared/game/index.ts'
import { BATTLE_FIELD, LEVELS, seeded } from './bot-teams.ts'

export interface AdviceRow {
  readonly attacker: { readonly level: BotLevel; readonly character: BotCharacter }
  readonly defender: { readonly level: BotLevel; readonly character: BotCharacter }
}

export interface AdviceField {
  readonly width: number
  readonly height: number
  readonly winLength: number
}

/** The attacker's result of one game. */
export type AdviceResult = 'won' | 'lost' | 'drawn'

/** One game of a row: the attacker (first) against the defender, with the seed of the game. */
export function playAdviceGame(
  row: AdviceRow,
  game: number,
  field: AdviceField = BATTLE_FIELD,
): AdviceResult {
  const random = seeded(game * 104729 + 7919 + field.width)
  const config: GameConfig = { ...field, players: ['cross', 'circle'] }
  const solver = new Solver(config, 0)
  let state: GameState = createGame(config)
  while (state.status.kind === 'playing') {
    const player = state.status.next
    const bot = player === 'cross' ? row.attacker : row.defender
    const cell = chooseMove(state, player, bot, random, { solver })
    if (cell === null) throw new Error('no move')
    const result = applyMove(state, { player, ...cell })
    if (!result.ok) throw new Error(`refused: ${result.error}`)
    state = result.state
  }
  if (state.status.kind !== 'won') return 'drawn'
  return state.status.winner === 'cross' ? 'won' : 'lost'
}

/** The rows of a pair of levels: every attacker character against every defender character. */
export function adviceRows(attacker: BotLevel, defender: BotLevel): AdviceRow[] {
  return BOT_CHARACTERS.flatMap((defending) =>
    BOT_CHARACTERS.map((attacking) => ({
      attacker: { level: attacker, character: attacking },
      defender: { level: defender, character: defending },
    })),
  )
}

/** Every pair of levels that happens in a world. */
export const LEVEL_PAIRS = LEVELS.flatMap((attacker) =>
  LEVELS.map((defender) => ({ attacker, defender })),
)

/** The 95 % interval (Wilson) of a share: `part` out of `whole`, as numbers between 0 and 1. */
export function wilson(part: number, whole: number): readonly [number, number] {
  const z = 1.96
  const p = part / whole
  const centre = (p + (z * z) / (2 * whole)) / (1 + (z * z) / whole)
  const half =
    (z * Math.sqrt((p * (1 - p)) / whole + (z * z) / (4 * whole * whole))) / (1 + (z * z) / whole)
  return [Math.max(0, centre - half), Math.min(1, centre + half)]
}

/**
 * Which attackers (by index) win clearly more or clearly less than the rest of a group: those whose
 * 95 % interval of the share of wins lies wholly above, or below, those of all the others.
 */
export function clearly(wins: readonly number[], games: number): { up: number[]; down: number[] } {
  const bands = wins.map((won) => wilson(won, games))
  const up: number[] = []
  const down: number[] = []
  bands.forEach(([low, high], index) => {
    const others = bands.filter((_, other) => other !== index)
    if (others.every(([, otherHigh]) => low > otherHigh)) up.push(index)
    if (others.every(([otherLow]) => high < otherLow)) down.push(index)
  })
  return { up, down }
}
