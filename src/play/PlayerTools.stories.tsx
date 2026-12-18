import type { Meta, StoryObj } from '@storybook/react-vite'
import { applyMove, createGame } from '../../shared/game/index.ts'
import type { GameState, Move } from '../../shared/game/index.ts'
import { roomConfig } from '../../shared/room.ts'
import { SHAPES } from '../shapes/shapes.ts'
import { Screen } from '../styleguide/Screen.tsx'
import { PlayerTools } from './PlayerTools.tsx'
import './Game.css'

/**
 * The player cards of a game with the eraser and the bomb, for 2 to 12 players, with tools used
 * and unused. Use the toolbar's Thema, Licht of donker and Taal, and a phone's viewport.
 */
const meta = {
  title: 'Onderdelen/Spelerskaarten met bom en gum',
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <Screen>
        <div className="game">
          <Story />
        </div>
      </Screen>
    ),
  ],
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

const NAMES = [
  'Sanne',
  'Ties',
  'Mama',
  'Opa Hendrikus-Jan',
  'Oma',
  'Lieke',
  'Bram',
  'Noor',
  'Finn',
  'Saar',
  'Daan',
  'Mila',
]

/** A game of `count` players in which the first has used the bomb and the second the eraser. */
function game(count: number): GameState {
  const ids = SHAPES.slice(0, count).map(({ id }) => id)
  const config = roomConfig(0, ids, { width: 15, height: 15, winLength: 5 }, true)
  // Everybody places a mark along the top, then the first two use a tool on one of them.
  const moves: Move[] = [
    ...ids.map((player, index) => ({ player, x: index, y: 0 })),
    { player: ids[0] ?? '', x: ids.length - 1, y: 0, kind: 'bomb' as const },
    { player: ids[1] ?? '', x: 0, y: 0, kind: 'erase' as const },
  ]
  return moves.reduce((state, move) => {
    const result = applyMove(state, move)
    if (!result.ok) throw new Error(result.error)
    return result.state
  }, createGame(config))
}

function cardsOf(count: number) {
  const state = game(count)
  const players = state.config.players.map((id, index) => ({ id, name: NAMES[index] ?? id }))
  return <PlayerTools game={state} players={players} />
}

export const Two: Story = { name: 'Twee spelers', render: () => cardsOf(2) }
export const Four: Story = { name: 'Vier spelers', render: () => cardsOf(4) }
export const Eight: Story = { name: 'Acht spelers', render: () => cardsOf(8) }
export const Twelve: Story = { name: 'Twaalf spelers', render: () => cardsOf(12) }
