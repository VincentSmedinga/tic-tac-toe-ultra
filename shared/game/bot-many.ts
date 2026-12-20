/**
 * What a cell is worth to the computer player at `medium` and `hard` in a game of three players or
 * more. Every other player blocks a win in one before it comes round again, so a mark that makes
 * one winning cell, or two, is blocked and its line is lost: a player only wins with a mark that
 * makes at least as many winning cells as there are players, a *strike*. So the computer builds
 * towards a strike instead of cutting off every line it sees, which made every such game a draw.
 * This is taste, not a rule: who wins is only ever asked of the engine.
 */
import { clumpValue, ownerOf, worth } from './bot-value.ts'
import type { Taste, Windows } from './bot-value.ts'
import type { GameState, PlayerId } from './game.ts'

/** A line that becomes one mark short of winning, but makes no strike: its next cell is blocked. */
const LONE_FOUR = 0.1
/** What a cell where a later mark strikes is worth to its player. */
const STRIKE_POINT = 20_000
/** How much of a strike point of somebody else a mark there takes away, before the character. */
const CUT = 0.03

/**
 * For every player and every empty cell: the cells where that player would win after a mark there,
 * from the windows of theirs that are two marks short. Worked out once for a move.
 */
export type Potential = ReadonlyMap<PlayerId, ReadonlyMap<number, ReadonlySet<number>>>

export function potentialOf(state: GameState, windows: Windows): Potential {
  const { cells, config } = state
  const all = new Map(config.players.map((player) => [player, new Map<number, Set<number>>()]))
  for (const window of windows.all) {
    const line = ownerOf(cells, window)
    if (line?.owner == null || line.marks !== config.winLength - 2) continue
    const own = all.get(line.owner)
    // Two marks short: exactly two of its cells are empty, and a mark on one makes the other win.
    const [a, b] = window.filter((index) => cells[index] === null)
    if (own === undefined || a === undefined || b === undefined) continue
    add(own, a, b)
    add(own, b, a)
  }
  return all
}

function add(cells: Map<number, Set<number>>, at: number, wins: number): void {
  const found = cells.get(at)
  if (found === undefined) cells.set(at, new Set([wins]))
  else found.add(wins)
}

/** What a cell with this many winning cells behind it is worth: a strike far more than the rest. */
function promise(winning: number, players: number): number {
  return winning >= players ? STRIKE_POINT : winning * winning
}

/** The empty cells where a mark of `player` makes a strike, as indexes. */
export function strikesOf(potential: Potential, player: PlayerId, players: number): number[] {
  const own = potential.get(player)
  if (own === undefined) return []
  return [...own].filter(([, wins]) => wins.size >= players).map(([index]) => index)
}

/**
 * What the empty cell `index` is worth to `player` with this taste, in a game of three or more:
 * the lines it makes longer (a lone four hardly), the cells it makes more promising for a strike,
 * a strike of somebody else it stops (the sooner they move the more), and what the character adds.
 */
export function crowdValue(
  state: GameState,
  windows: Windows,
  potential: Potential,
  index: number,
  player: PlayerId,
  taste: Taste,
): number {
  const { config, cells } = state
  const { players, winLength } = config
  const me = players.indexOf(player)
  const mine = potential.get(player)
  let value = 0
  let threatens = false
  let joined = 0
  // The cells that get a new winning cell behind them, from lines this mark makes two short.
  const gained = new Map<number, Set<number>>()
  for (const window of windows.through[index] ?? []) {
    const line = ownerOf(cells, window)
    if (line === undefined || (line.owner !== null && line.owner !== player)) continue
    if (line.owner === player) joined++
    const after = line.marks + 1
    if (after === winLength - 1) {
      threatens = true
      value += worth(line.marks, winLength) * taste.attack * LONE_FOUR
      continue
    }
    value += worth(line.marks, winLength) * taste.attack
    if (after !== winLength - 2) continue
    const [a, b] = window.filter((cell) => cell !== index && cells[cell] === null)
    if (a === undefined || b === undefined) continue
    add(gained, a, b)
    add(gained, b, a)
  }
  for (const [at, wins] of gained) {
    const before = mine?.get(at) ?? new Set<number>()
    // A winning cell of `at` that this mark takes is gone.
    const grown = new Set([...before, ...wins])
    grown.delete(index)
    value +=
      (promise(grown.size, players.length) - promise(before.size, players.length)) * taste.attack
  }
  for (const [other, theirs] of potential) {
    const wins = other === player ? undefined : theirs.get(index)
    if (wins === undefined || wins.size < players.length) continue
    const wait = (players.indexOf(other) - me + players.length) % players.length
    value += (STRIKE_POINT * CUT * taste.defend) / (1 + 0.35 * (wait - 1))
  }
  // Sitting next to the marks of others (`taste.crowd`) is left out: here it cuts off so many lines
  // that games of four were won half as often.
  if (threatens) value += taste.threat
  return value + clumpValue(cells, config.width, index, player, joined, taste)
}
