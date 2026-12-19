import { useEffect, useState } from 'react'
import type { GameState } from '../../shared/game/index.ts'
import type { Motion } from '../motion/preference.ts'
import { removalEnd, removalPlan } from '../motion/removal.ts'
import type { RemovalPlan } from '../motion/removal.ts'

/**
 * The removal that is playing now: set when a turn with a tool is added to a board that was
 * already shown, and until it is over or another turn comes. A board that is first shown after a
 * removal, or that jumps over several turns or steps back, plays nothing. `turn` tells one removal
 * from the next.
 */
export function useRemoval(
  game: GameState,
  motion: Motion,
): { readonly turn: number; readonly plan: RemovalPlan } | null {
  const turns = game.moves.length
  const [seen, setSeen] = useState(turns)
  const [playing, setPlaying] = useState<number | null>(null)
  if (seen !== turns) {
    setSeen(turns)
    setPlaying(turns === seen + 1 && game.moves.at(-1)?.kind !== undefined ? turns : null)
  }

  const kind = game.moves.at(-1)?.kind
  const plan = playing === turns && kind !== undefined ? removalPlan(kind, motion) : null
  const duration = plan === null ? null : removalEnd(plan)
  useEffect(() => {
    if (playing === null || duration === null) return
    const timer = setTimeout(() => {
      setPlaying(null)
    }, duration)
    return () => {
      clearTimeout(timer)
    }
  }, [playing, duration])

  return plan === null ? null : { turn: turns, plan }
}
