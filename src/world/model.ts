import { setBotMode } from '../online/identity.ts'
import { navigate } from '../online/route.ts'
import type { WorldView } from '../../shared/world-protocol.ts'
import type { Battle, World } from '../../shared/world/rules.ts'

/**
 * The world as the rules (`shared/world/rules.ts`) have it, from what `GET /api/worlds/:id` tells:
 * the server's answer is the same state, with an id and your place in it (`you`) added.
 */
export function worldOf(view: WorldView): World {
  const { width, height, winLength, outline } = view.field
  return {
    field: { width, height, winLength, ...(outline === undefined ? {} : { outline }) },
    players: view.players,
    owners: view.owners,
    battles: view.battles,
    fights: view.fights,
    squires: view.squires,
    startedAt: view.startedAt,
    endedAt: view.endedAt,
    winner: view.winner,
    ...(view.easier === true ? { easier: true as const } : {}),
  }
}

/** How many lives you have left in a world; 0 when you are no player of it. */
export function livesOf(view: WorldView): number {
  return view.players.find(({ id }) => id === view.you)?.lives ?? 0
}

/** The battle played last, which is the one that ended a world that has ended. */
export function lastBattle(view: WorldView): Battle | undefined {
  return view.battles.at(-1)
}

/** "Nieuwe wereld": back to "Tegen een bot", with the Wereld choice. */
export function startNewWorld(): void {
  setBotMode('world')
  navigate('/bot')
}
