import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyMove, createGame } from '../../shared/game/index.ts'
import type { GameConfig } from '../../shared/game/index.ts'
import type { RecordedGame } from '../../shared/play-style.ts'
import {
  clearRecordedGames,
  getRecordedGames,
  getWho,
  recordGame,
  setWho,
  takeWantedBot,
  wantBot,
} from './playStyleRecord.ts'

const CONFIG: GameConfig = { width: 7, height: 7, winLength: 5, players: ['cross', 'circle'] }

/** A game in which cross makes `count` moves in column 0 and circle answers in column 6. */
function game(count: number, offset = 0): RecordedGame {
  let state = createGame(CONFIG)
  for (let i = 0; i < count; i++) {
    for (const [player, x] of [
      ['cross', 0],
      ['circle', 6],
    ] as const) {
      const result = applyMove(state, { player, x, y: (2 * i + offset) % 7 })
      if (result.ok) state = result.state
    }
  }
  return {
    config: CONFIG,
    moves: state.moves.map(({ player, x, y }) => ({ player, x, y })),
    seat: 'cross',
  }
}

afterEach(() => {
  clearRecordedGames()
  window.localStorage.clear()
})

describe('the record of games', () => {
  it('keeps a game that can be read, with its config, moves and seat and nothing else', () => {
    const played = game(5)
    recordGame(played)
    expect(getRecordedGames()).toEqual([played])
    const stored = window.localStorage.getItem('tic-tac-toe-ultra.play-style') ?? ''
    expect(Object.keys((JSON.parse(stored) as object[])[0] ?? {}).sort()).toEqual([
      'config',
      'moves',
      'seat',
    ])
  })

  it('leaves out a game that is too short, and one it has already', () => {
    recordGame(game(3))
    expect(getRecordedGames()).toHaveLength(0)
    recordGame(game(5))
    recordGame(game(5))
    expect(getRecordedGames()).toHaveLength(1)
  })

  it('keeps the last eight, newest first', () => {
    const played = [0, 1, 2, 3, 4, 5, 6].map((offset) => game(5, offset))
    played.push(game(6, 0), game(6, 1), game(6, 2))
    for (const one of played) recordGame(one)
    const kept = getRecordedGames()
    expect(kept).toHaveLength(8)
    expect(kept[0]).toEqual(played[9])
    expect(kept.at(-1)).toEqual(played[2])
  })

  it('is cleared, with the choice of who you are on one screen', () => {
    recordGame(game(5))
    setWho('1')
    clearRecordedGames()
    expect(getRecordedGames()).toHaveLength(0)
    expect(getWho()).toBeNull()
  })

  it('reads nothing from a record that is not its own', () => {
    window.localStorage.setItem('tic-tac-toe-ultra.play-style', '{"nonsense":true}')
    expect(getRecordedGames()).toHaveLength(0)
    window.localStorage.setItem('tic-tac-toe-ultra.play-style', 'not json')
    expect(getRecordedGames()).toHaveLength(0)
  })

  it('falls back to memory when the device keeps nothing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('off')
    })
    recordGame(game(5))
    expect(getRecordedGames()).toHaveLength(1)
  })

  it('hands the bot the card asked for over once', () => {
    wantBot({ level: 'hard', character: 'builder' })
    expect(takeWantedBot()).toEqual({ level: 'hard', character: 'builder' })
    expect(takeWantedBot()).toBeNull()
  })

  it('sends nothing anywhere: no request and no socket', () => {
    const fetch = vi.fn()
    const socket = vi.fn()
    vi.stubGlobal('fetch', fetch)
    vi.stubGlobal('WebSocket', socket)
    vi.stubGlobal('XMLHttpRequest', socket)
    const beacon = vi.fn()
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true })
    recordGame(game(5))
    getRecordedGames()
    clearRecordedGames()
    expect(fetch).not.toHaveBeenCalled()
    expect(socket).not.toHaveBeenCalled()
    expect(beacon).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})
