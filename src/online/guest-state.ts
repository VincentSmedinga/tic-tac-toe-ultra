import type { StateMessage } from '../../shared/protocol.ts'

/** How long "<naam> kijkt mee" stays on the screen. */
export const ARRIVAL_MS = 5000

/** Whether the one who reads this watches the room as a guest. */
export function isGuest(state: StateMessage): boolean {
  return state.guests?.some((guest) => guest.id === state.you) === true
}

/**
 * The people who got a seat from the next round on: in the room, not in this round's game, and not
 * left.
 */
export function nextRoundPlayers(state: StateMessage): StateMessage['players'] {
  const playing = state.config?.players ?? []
  return state.players.filter(
    (player) =>
      player.ai === undefined &&
      player.left !== true &&
      player.shape !== undefined &&
      !playing.includes(player.shape),
  )
}
