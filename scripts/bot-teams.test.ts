import { describe, expect, it } from 'vitest'
import { playTeamGame, teamRows } from './bot-teams.ts'
import type { TeamRow } from './bot-teams.ts'

/** A small field, so that a whole game is quick; the rules of a battle are the same. */
const SMALL = { width: 5, height: 5, winLength: 4 } as const

const BOTH: TeamRow = {
  name: 'test',
  attacker: 'medium',
  defender: 'medium',
  attackerHelper: 'medium',
  defenderHelper: 'easy',
  characters: 'table',
  starts: 'attacker',
}

describe('the games of battles with squires', () => {
  it('plays a game of two helpers to its end, every move one the engine accepts', () => {
    // `playTeamGame` throws on a move `applyMove` refuses or a seat without a bot.
    for (let game = 0; game < 4; game++) {
      const outcome = playTeamGame(BOTH, game, SMALL)
      expect(outcome.moves).toBeGreaterThan(0)
      // Every side's second, fourth … mark is its helper's, so a game has them.
      expect(outcome.helperMoves).toBeGreaterThan(0)
      expect(outcome.helperMoves).toBeLessThan(outcome.moves)
    }
  })

  it('plays a game alone, and the other way round when the starter alternates', () => {
    const alone: TeamRow = {
      ...BOTH,
      attackerHelper: null,
      defenderHelper: null,
      characters: 'balanced',
      starts: 'alternate',
    }
    for (let game = 0; game < 4; game++) {
      expect(playTeamGame(alone, game, SMALL).helperMoves).toBe(0)
    }
  })

  it('gives the same game for the same number', () => {
    // The time of the slowest move depends on the computer, so it is left out.
    const play = (game: number) => ({ ...playTeamGame(BOTH, game, SMALL), slowest: 0 })
    for (let game = 0; game < 4; game++) expect(play(game)).toEqual(play(game))
  })

  it('has each row once, and the rows the issue asks for', () => {
    const rows = teamRows()
    expect(new Set(rows.map(({ name }) => name)).size).toBe(rows.length)
    const has = (test: (row: TeamRow) => boolean) => rows.some(test)
    // The leaders' levels against each other, alone, one side helped and both.
    for (const attacker of ['easy', 'medium', 'hard']) {
      for (const defender of ['easy', 'medium', 'hard']) {
        const pair = rows.filter((row) => row.attacker === attacker && row.defender === defender)
        expect(pair.some((row) => row.attackerHelper === null && row.defenderHelper === null)).toBe(
          true,
        )
        expect(pair.some((row) => row.attackerHelper !== null && row.defenderHelper === null)).toBe(
          true,
        )
        expect(pair.some((row) => row.attackerHelper === null && row.defenderHelper !== null)).toBe(
          true,
        )
        expect(pair.some((row) => row.attackerHelper !== null && row.defenderHelper !== null)).toBe(
          true,
        )
      }
    }
    // A helper of every level.
    for (const level of ['easy', 'medium', 'hard']) {
      expect(has((row) => row.attackerHelper === level)).toBe(true)
      expect(has((row) => row.defenderHelper === level)).toBe(true)
    }
  })
})
