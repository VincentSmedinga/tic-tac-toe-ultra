import type { Tool } from '../../shared/game/index.ts'
import { GENTLE_MS } from './play.ts'
import type { Motion } from './preference.ts'

/**
 * How a removal is seen: the bomb drops and throws the pawns outward, the eraser wipes a pawn away,
 * and for who wants less motion, or none, the pawn only fades into its ghost. Nothing here knows
 * about React or the browser: it picks, and `play/Removal.css` plays what was picked.
 */
export type RemovalVariant = Tool | 'fade'

/** The three stretches of a removal, one after the other, in milliseconds. */
export interface RemovalPlan {
  readonly variant: RemovalVariant
  /** The bomb drops, or the eraser comes in. */
  readonly enter: number
  /** The ring goes out, or the eraser wipes and the shape un-draws. */
  readonly act: number
  /** The pawns slide away, or the eraser leaves; the ghosts appear. */
  readonly leave: number
}

const PLANS: Record<RemovalVariant, RemovalPlan> = {
  bomb: { variant: 'bomb', enter: 200, act: 250, leave: 300 },
  erase: { variant: 'erase', enter: 150, act: 400, leave: 150 },
  fade: { variant: 'fade', enter: 0, act: 0, leave: GENTLE_MS },
}

/**
 * The plan for a removal with this tool. A removal is something that happened to the field and not
 * decoration, so it still fades with the animations switched off (docs/architecture/motion.md).
 */
export function removalPlan(tool: Tool, motion: Motion): RemovalPlan {
  return PLANS[motion === 'full' ? tool : 'fade']
}

/** How long a removal takes from its start to its end. */
export function removalEnd({ enter, act, leave }: RemovalPlan): number {
  return enter + act + leave
}
