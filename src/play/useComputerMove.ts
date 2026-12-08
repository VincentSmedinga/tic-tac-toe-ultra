import { useEffect, useEffectEvent } from 'react'
import type { Cell, GameState } from '../../shared/game/index.ts'
import { newSeed } from '../motion/random.ts'
import type { Bots } from './computer.ts'

/**
 * Makes a bot's move when it is its turn, one bot at a time: it is asked at once, and the move is
 * played when it has answered and its pause is over. The first bot after you waits longer than one
 * that follows another bot. A game that changes meanwhile (the next round, back to the choices)
 * drops the answer.
 */
export function useComputerMove(
  game: GameState,
  bots: Bots | undefined,
  play: (cell: Cell) => void,
): void {
  const move = useEffectEvent((signal: AbortSignal) => {
    if (!bots || game.status.kind !== 'playing') return
    const { next } = game.status
    const player = bots.players.find(({ shape }) => shape === next)
    if (!player) return
    const last = game.moves.at(-1)
    const afterBot = bots.players.some(({ shape }) => shape === last?.player)
    const started = Date.now()
    const wait = bots.pause(game.config, afterBot)
    void bots.think(game, player.shape, player.bot, newSeed()).then((cell) => {
      if (!cell || signal.aborted) return
      const timer = setTimeout(
        () => {
          play(cell)
        },
        Math.max(0, wait - (Date.now() - started)),
      )
      signal.addEventListener('abort', () => {
        clearTimeout(timer)
      })
    })
  })

  // Once for every position, whatever else changes on the screen.
  useEffect(() => {
    const controller = new AbortController()
    move(controller.signal)
    return () => {
      controller.abort()
    }
  }, [game])
}
