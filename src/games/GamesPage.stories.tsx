import type { Meta, StoryObj } from '@storybook/react-vite'
import { useGlobals } from 'storybook/preview-api'
import type { GameSummary } from '../../shared/protocol.ts'
import type { ListedWorld } from '../../shared/world-protocol.ts'
import type { OwnStatsApi } from '../stats/api.ts'
import { Screen } from '../styleguide/Screen.tsx'
import type { GamesApi } from './api.ts'
import { GamesPage } from './GamesPage.tsx'
import {
  ASIA_GOING,
  EURASIA_GOING,
  SHARED_GOING,
  SOLO_GOING,
  SOLO_OVER,
  SOLO_WON,
} from './worlds-fixture.ts'

const GAMES: GameSummary[] = [
  {
    id: 'games-games-game',
    finishedAt: Date.UTC(2026, 10, 2, 19, 5),
    players: [{ id: 'cross', name: 'Anna' }, { id: 'heart' }],
    result: { kind: 'won', winner: 'cross' },
    width: 5,
    height: 5,
    moves: 14,
  },
  {
    id: 'games-games-gam2',
    finishedAt: Date.UTC(2026, 10, 1, 16, 40),
    players: [
      { id: 'cross', name: 'Anna' },
      { id: 'circle', name: 'Bo' },
    ],
    result: { kind: 'draw' },
    width: 3,
    height: 3,
    moves: 9,
  },
]

const api = (worlds: ListedWorld[]): GamesApi => ({
  listGames: () => Promise.resolve({ games: GAMES }),
  getGame: () => Promise.resolve(null),
  listWorlds: () => Promise.resolve(worlds),
})

const ownStats: OwnStatsApi = {
  getOwnStats: () =>
    Promise.resolve({ games: 2, won: 1, lost: 0, drawn: 1, unknown: 0, favourite: null }),
}

/**
 * Spellen (issue #157): the worlds of this browser above its played games. A card per world, with a
 * small map of who holds what; the worlds that are going come first. Use the toolbar's Thema, Licht
 * of donker and Taal, and the viewport for a phone.
 */
const meta = {
  title: 'Onderdelen/Spellen',
  component: GamesPage,
  parameters: { layout: 'fullscreen' },
  args: { ownStats },
  // The page reads the language when it is shown (see .storybook/preview.tsx).
  render: function Render(args) {
    const [{ language }] = useGlobals()
    return (
      <Screen>
        <GamesPage key={String(language)} {...args} />
      </Screen>
    )
  },
} satisfies Meta<typeof GamesPage>

export default meta
type Story = StoryObj<typeof meta>

/** A world that is going, one that was won and one that is over. */
export const Worlds: Story = {
  name: 'Werelden',
  args: { api: api([SOLO_WON, SOLO_GOING, SOLO_OVER]) },
}

/** A world played alone and one shared with two others, on a phone. */
export const TwoWorlds: Story = {
  name: 'Twee werelden op een telefoon',
  args: { api: api([SHARED_GOING, SOLO_GOING]) },
  globals: { viewport: { value: 'phone', isRotated: false } },
}

/** A world on each map: the name of its map is the title, with that map small. */
export const TwoMaps: Story = {
  name: 'Werelden op drie kaarten',
  args: { api: api([EURASIA_GOING, ASIA_GOING, SHARED_GOING, SOLO_WON]) },
}

/** The same on a phone. */
export const TwoMapsPhone: Story = {
  name: 'Werelden op drie kaarten, op een telefoon',
  args: { api: api([EURASIA_GOING, ASIA_GOING, SOLO_WON]) },
  globals: { viewport: { value: 'phone', isRotated: false } },
}

/** Without a world the part isn't there. */
export const NoWorlds: Story = { name: 'Zonder werelden', args: { api: api([]) } }
