import { createWorld, finishBattle, startBattle } from '../../shared/world/rules.ts'
import type { CountryCode, World } from '../../shared/world/rules.ts'
import { WORLD_MAP } from './worldMap.ts'

/** Your id in the worlds of the stories and tests. */
export const ME = 'me'

/**
 * A world as the stories and tests need it: you (a cross) began in the Netherlands and have won
 * the countries in `won`, one battle each, in that order, and have lost `lost` lives.
 */
export function sampleWorld(won: readonly CountryCode[] = ['BEL'], lost = 0, begin = 'NLD'): World {
  const made = createWorld(WORLD_MAP, {
    players: [{ id: ME, shape: 'cross', name: '', country: begin }],
    now: 0,
  })
  if (!made.ok) throw new Error(`the sample world was not made: ${made.error}`)
  let world = made.world
  const present = new Set([ME])
  for (const country of won) {
    const started = startBattle(world, WORLD_MAP, ME, country, present, 1)
    if (!started.ok) throw new Error(`${country} can't be attacked yet: ${started.error}`)
    const finished = finishBattle(started.world, {
      country,
      attacker: ME,
      result: 'attacker',
      gameId: `game-${country}`,
      now: 2,
    })
    if (!finished.ok) throw new Error(`${country} was not won`)
    world = finished.world
  }
  return {
    ...world,
    players: world.players.map((player) => ({ ...player, lives: player.lives - lost })),
  }
}
