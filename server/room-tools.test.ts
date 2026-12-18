import { describe, expect, it, vi } from 'vitest'
import { gameOf, newRoom, join, play, playBot, addBot } from './room-logic.ts'
import type { Change, RoomState } from './room-logic.ts'

// The computer player that uses tools is issue #227: here it is told what to answer.
vi.mock('../shared/game/index.ts', async (original) => ({
  ...(await original()),
  chooseMove: () => ({ x: 0, y: 0, kind: 'erase' }),
}))

function room(change: Change | null): RoomState {
  if (change?.ok !== true) throw new Error(change?.error ?? 'no change')
  return change.room
}

describe('a bot in a room with tools', () => {
  it('has its tool move played as the engine chose it', () => {
    let state = newRoom({ width: 7, height: 7, winLength: 5 }, 3, true)
    state = room(join(state, 'anna', 'Anna', 'cross', true))
    state = room(addBot(state, 'anna', '3'))
    state = room(join(state, 'bas', 'Bas', 'heart', true))
    state = room(play(state, 'anna', { x: 0, y: 0 }))
    state = room(play(state, 'bas', { x: 1, y: 1 }))
    state = room(playBot(state, () => 0.5))
    expect(state.moves.at(-1)).toEqual({ player: 'circle', x: 0, y: 0, kind: 'erase' })
    expect(gameOf(state).kind).toBe('game')
  })
})
