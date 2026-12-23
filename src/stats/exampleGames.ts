/**
 * Games played by a bot of a known character and level against a medium bot, for the stories and
 * the tests of the card "Zo speel jij": with the same numbers they are the same games every time.
 */
import { applyMove, chooseMove, createGame } from '../../shared/game/index.ts'
import type { Bot, GameConfig } from '../../shared/game/index.ts'
import type { RecordedGame } from '../../shared/play-style.ts'

const SEVEN: GameConfig = { width: 7, height: 7, winLength: 5, players: ['cross', 'circle'] }

function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** `count` games of `subject` on 7 × 7, newest first, alternating who begins. */
export function exampleGames(
  subject: Bot,
  count: number,
  config: GameConfig = SEVEN,
): RecordedGame[] {
  return Array.from({ length: count }, (_, game) => {
    const random = seeded(game * 7919 + 13)
    const seat = game % 2
    const opponent: Bot = { level: 'medium', character: game % 2 === 0 ? 'defender' : 'attacker' }
    let state = createGame(config)
    while (state.status.kind === 'playing') {
      const player = state.status.next
      const bot = config.players.indexOf(player) === seat ? subject : opponent
      const cell = chooseMove(state, player, bot, random)
      if (cell === null) break
      const result = applyMove(state, { player, ...cell })
      if (!result.ok) break
      state = result.state
    }
    return {
      config,
      moves: state.moves.map(({ player, x, y }) => ({ player, x, y })),
      seat: config.players[seat] ?? 'cross',
    }
  })
}
