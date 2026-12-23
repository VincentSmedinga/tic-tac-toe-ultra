import { describe, expect, it } from 'vitest'
import { applyMove, BOT_CHARACTERS, chooseMove, createGame } from './game/index.ts'
import type { Bot, GameConfig } from './game/index.ts'
import { at, countsForStyle, MAX_GAMES, readPlayStyle } from './play-style.ts'
import type { RecordedGame } from './play-style.ts'

/** A small deterministic generator, so that every run plays the same games. */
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

const SEVEN: GameConfig = { width: 7, height: 7, winLength: 5, players: ['cross', 'circle'] }
const THREE: GameConfig = { width: 3, height: 3, winLength: 3, players: ['cross', 'circle'] }

/** A game of `subject` against a medium bot of another character, the subject in seat `game % 2`. */
function played(subject: Bot, game: number, config: GameConfig = SEVEN): RecordedGame {
  const random = seeded(game * 7919 + 13)
  const seat = game % 2
  const opponent: Bot = { level: 'medium', character: game % 2 === 0 ? 'defender' : 'attacker' }
  let state = createGame(config)
  while (state.status.kind === 'playing') {
    const player = state.status.next
    const bot = config.players.indexOf(player) === seat ? subject : opponent
    const cell = chooseMove(state, player, bot, random)
    if (cell === null) throw new Error('no move')
    const result = applyMove(state, { player, ...cell })
    if (!result.ok) throw new Error(result.error)
    state = result.state
  }
  return {
    config,
    moves: state.moves.map(({ player, x, y }) => ({ player, x, y })),
    seat: at(config.players, seat),
  }
}

const games = (subject: Bot, count: number, config?: GameConfig) =>
  Array.from({ length: count }, (_, game) => played(subject, game, config))

describe('readPlayStyle', () => {
  it.each(BOT_CHARACTERS)('names a medium %s from eight of its games', (character) => {
    const style = readPlayStyle(games({ level: 'medium', character }, 8))
    expect(style).toEqual({ character, level: 'medium', games: 8 })
  })

  it('reads the level apart from the character', () => {
    for (const level of ['easy', 'medium'] as const) {
      expect(readPlayStyle(games({ level, character: 'attacker' }, 8))?.level).toBe(level)
    }
  })

  it('reads only the level on a small field', () => {
    const style = readPlayStyle(games({ level: 'medium', character: 'balanced' }, 8, THREE))
    expect(style?.character).toBeNull()
    expect(style?.level).toBe('medium')
  })

  it('shows nothing with fewer than three games, and counts the games it read', () => {
    const all = games({ level: 'medium', character: 'builder' }, 5)
    expect(readPlayStyle(all.slice(0, 2))).toBeNull()
    expect(readPlayStyle(all.slice(0, 3))?.games).toBe(3)
  })

  it('reads the newest eight games and no more', () => {
    const all = games({ level: 'medium', character: 'defender' }, MAX_GAMES + 4)
    expect(readPlayStyle(all)?.games).toBe(MAX_GAMES)
  })

  it('leaves out games that are too short, with tools or with helpers, or of a seat that is not there', () => {
    const [game] = games({ level: 'medium', character: 'balanced' }, 1)
    expect(game && countsForStyle(game)).toBe(true)
    if (!game) return
    expect(countsForStyle({ ...game, moves: game.moves.slice(0, 4) })).toBe(false)
    expect(countsForStyle({ ...game, config: { ...game.config, tools: true } })).toBe(false)
    expect(countsForStyle({ ...game, config: { ...game.config, helpers: ['cross'] } })).toBe(false)
    expect(countsForStyle({ ...game, seat: 'square' })).toBe(false)
  })

  it('needs three own moves on a small field, not five', () => {
    const [game] = games({ level: 'medium', character: 'balanced' }, 1, THREE)
    expect(game && countsForStyle(game)).toBe(true)
  })

  it('does not read a game that does not replay', () => {
    const [game] = games({ level: 'medium', character: 'balanced' }, 1)
    if (!game) throw new Error('no game')
    const broken = { ...game, moves: [...game.moves, ...game.moves.slice(0, 1)] }
    expect(readPlayStyle([broken, broken, broken])).toBeNull()
  })
})
