import type { Meta, StoryObj } from '@storybook/react-vite'
import { useGlobals } from 'storybook/preview-api'
import type { Move } from '../../shared/game/index.ts'
import type { StoredGame } from '../../shared/protocol.ts'
import type { RoomApi } from '../online/api.ts'
import '../play/Game.css'
import { Screen } from '../styleguide/Screen.tsx'
import type { GamesApi } from './api.ts'
import { GamePage } from './GamePage.tsx'

const at = (player: string, x: number, y: number): Move => ({ player, x, y })

/** Anna and Cirkel against two bots on 5 × 5, four in a row; the first bot wins the left column. */
const WITH_BOTS: StoredGame = {
  id: 'bots-bots-bots-b',
  finishedAt: Date.UTC(2026, 11, 6, 15, 42),
  startedAt: Date.UTC(2026, 11, 6, 15, 38),
  config: { width: 5, height: 5, winLength: 4, players: ['cross', 'heart', 'circle', 'star'] },
  moves: [
    at('cross', 2, 2),
    at('heart', 0, 0),
    at('circle', 3, 3),
    at('star', 4, 4),
    at('cross', 2, 3),
    at('heart', 0, 1),
    at('circle', 3, 2),
    at('star', 4, 3),
    at('cross', 2, 1),
    at('heart', 0, 2),
    at('circle', 1, 1),
    at('star', 4, 2),
    at('cross', 1, 3),
    at('heart', 0, 3),
  ],
  players: [
    { id: 'cross', name: 'Anna' },
    { id: 'heart', ai: { level: 'hard', character: 'attacker' } },
    { id: 'circle' },
    { id: 'star', ai: { level: 'easy', character: 'wild' } },
  ],
  result: { kind: 'won', winner: 'heart' },
}

/** A battle of a world on 7 × 7, five in a row: the cross takes France along the top. */
const BATTLE: StoredGame = {
  id: 'battle-battle-ba',
  finishedAt: Date.UTC(2026, 11, 6, 15, 42),
  startedAt: Date.UTC(2026, 11, 6, 15, 39),
  config: { width: 7, height: 7, winLength: 5, players: ['cross', 'circle'] },
  moves: [
    at('cross', 1, 0),
    at('circle', 3, 3),
    at('cross', 2, 0),
    at('circle', 3, 4),
    at('cross', 3, 0),
    at('circle', 0, 0),
    at('cross', 4, 0),
    at('circle', 3, 2),
    at('cross', 5, 0),
  ],
  players: [
    { id: 'cross' },
    { id: 'circle', ai: { level: 'hard', character: 'wild' }, country: 'FRA' },
  ],
  result: { kind: 'won', winner: 'cross' },
  worldId: 'world-world-worl',
}

/** The same field with schildknapen: Germany plays beside the cross, Poland beside France. */
const TEAM_BATTLE: StoredGame = {
  ...BATTLE,
  id: 'team-team-team-t',
  config: { ...BATTLE.config, helpers: ['cross', 'circle'] },
  moves: [0, 1, 2, 3, 4].flatMap((x): Move[] => {
    const helper = x % 2 === 1 ? { helper: true as const } : {}
    return [
      { ...at('cross', x + 1, 0), ...helper },
      ...(x < 4 ? [{ ...at('circle', x + 1, 3 + (x % 2)), ...helper }] : []),
    ]
  }),
  players: [
    { id: 'cross', helper: { country: 'DEU', ai: { level: 'medium', character: 'defender' } } },
    {
      id: 'circle',
      ai: { level: 'hard', character: 'wild' },
      country: 'FRA',
      helper: { country: 'POL', ai: { level: 'easy', character: 'balanced' } },
    },
  ],
}

const api: GamesApi = {
  listGames: () => Promise.resolve({ games: [] }),
  getGame: () => Promise.resolve(WITH_BOTS),
  listWorlds: () => Promise.resolve([]),
}
const rooms: RoomApi = {
  createRoom: () => Promise.reject(new Error('no rooms in the style guide')),
  roomExists: () => Promise.resolve(false),
}

/** A game with bom en gum on 7 × 7: the cross erases one pawn and wins along the top. */
const WITH_TOOLS: StoredGame = {
  ...BATTLE,
  id: 'tools-tools-tool',
  config: { width: 7, height: 7, winLength: 5, players: ['cross', 'circle'], tools: true },
  moves: [
    at('cross', 0, 0),
    at('circle', 0, 2),
    { ...at('cross', 0, 2), kind: 'erase' },
    ...[0, 1, 2, 3].flatMap((x) => [at('circle', x, 4), at('cross', x + 1, 0)]),
  ],
  players: [{ id: 'cross', name: 'Anna' }, { id: 'circle' }],
  worldId: undefined,
}

const meta = {
  title: 'Onderdelen/Gespeeld spel',
  component: GamePage,
  parameters: { layout: 'fullscreen' },
  args: { id: WITH_BOTS.id, api, rooms },
  // The page reads the language when it is shown (see .storybook/preview.tsx).
  render: function Render(args) {
    const [{ language }] = useGlobals()
    return (
      <Screen>
        <GamePage key={String(language)} {...args} />
      </Screen>
    )
  },
} satisfies Meta<typeof GamePage>

export default meta
type Story = StoryObj<typeof meta>

/** A played game of two people and two bots: who played, each bot with how it played, and the replay. */
export const WithBots: Story = { name: 'Met twee bots' }

/** A battle of a world: the bot is called by its country, and the page leads to the world. */
export const WorldBattle: Story = {
  name: 'Potje van een wereld',
  args: { id: BATTLE.id, api: { ...api, getGame: () => Promise.resolve(BATTLE) } },
}

/** A battle with schildknapen: the two sides say who played and how, in place of the list. */
export const TeamBattle: Story = {
  name: 'Potje met schildknapen',
  args: { id: TEAM_BATTLE.id, api: { ...api, getGame: () => Promise.resolve(TEAM_BATTLE) } },
}

export const TeamBattlePhone: Story = {
  ...TeamBattle,
  name: 'Potje met schildknapen, telefoon',
  globals: { viewport: { value: 'phone', isRotated: false } },
}

export const TeamBattleDark: Story = {
  ...TeamBattle,
  name: 'Potje met schildknapen, donker',
  globals: { scheme: 'dark' },
}

/** A game with bom en gum says so, counts turns, and says why no move is judged. */
export const WithTools: Story = {
  name: 'Potje met bom en gum',
  args: { id: WITH_TOOLS.id, api: { ...api, getGame: () => Promise.resolve(WITH_TOOLS) } },
}
