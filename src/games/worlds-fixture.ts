import type { ListedWorld } from '../../shared/world-protocol.ts'
import { createWorld } from '../../shared/world/rules.ts'
import type { CountryCode, World } from '../../shared/world/rules.ts'
import { summaryOf } from '../../server/world-session.ts'
import { ME, sampleWorld } from '../world/sample.ts'
import { WORLD_MAP } from '../world/worldMap.ts'

/**
 * Worlds as `GET /api/worlds` lists them, for the tests and stories of Spellen: the summary is the
 * server's own (`summaryOf`), of a world made with the rules.
 */
function listed(id: string, world: World, changedAt: number, you: string = ME): ListedWorld {
  return { ...summaryOf({ id, world, tokens: {}, attacks: [] }), you, changedAt }
}

const DAY = 24 * 60 * 60 * 1000
const START = Date.UTC(2026, 9, 15, 12)

/** Alone from the Netherlands: twelve countries after eleven battles won, and one life lost. */
export const SOLO_GOING = listed(
  'solo-going-world',
  sampleWorld(['BEL', 'LUX', 'DEU', 'DNK', 'FRA', 'CHE', 'AUT', 'CZE', 'POL', 'GBR', 'IRL'], 1),
  START + 20 * DAY,
)

function shared(): World {
  const made = createWorld(WORLD_MAP, {
    players: [
      { id: '1', shape: 'heart', name: 'Sanne', country: 'FRA' },
      { id: '2', shape: 'cross', name: 'Vincent', country: 'NLD' },
      { id: '3', shape: 'star', name: 'Ties', country: 'POL' },
    ],
    now: START,
  })
  if (!made.ok) throw new Error(`the shared world was not made: ${made.error}`)
  const mine: CountryCode[] = ['BEL', 'LUX']
  return {
    ...made.world,
    owners: {
      ...made.world.owners,
      ...Object.fromEntries(mine.map((code) => [code, { kind: 'player', id: '2' }])),
      ESP: { kind: 'player', id: '1' },
    },
  }
}

/** With Sanne and Ties: you are the second player, from the Netherlands, with three countries. */
export const SHARED_GOING = listed('shared-going-wor', shared(), START + 21 * DAY, '2')

function ended(begin: CountryCode, holder: World['owners'][CountryCode], lives: number): World {
  const world = sampleWorld([], 3 - lives, begin)
  return {
    ...world,
    owners: Object.fromEntries(WORLD_MAP.map(({ code }) => [code, holder])),
    startedAt: START,
    endedAt: START + 19 * DAY,
    winner: holder.kind === 'player' ? holder.id : null,
  }
}

/** Won from Malta, with every country, on 3 November 2026. */
export const SOLO_WON = listed(
  'solo-won-world-w',
  ended('MLT', { kind: 'player', id: ME }, 2),
  START + 19 * DAY,
)

/** Over: the lives are gone and France holds every country. */
export const SOLO_OVER = listed(
  'solo-over-world-',
  ended('NLD', { kind: 'bot', country: 'FRA' }, 0),
  START + 19 * DAY,
)
