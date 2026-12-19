import type { Meta, StoryObj } from '@storybook/react-vite'
import { useEffect, useRef } from 'react'
import type { ErrorCode, StateMessage } from '../../shared/protocol.ts'
import { roomConfig } from '../../shared/room.ts'
import { Screen } from '../styleguide/Screen.tsx'
import { OnlineGame } from './OnlineGame.tsx'
import { Lobby } from './RoomPage.tsx'

/**
 * Bots in a room (issue #138): the one who made it puts a bot on a free seat with "Bot hier" and
 * opens its row to change it; everybody else reads the bots as text. Use the toolbar's Thema, Licht
 * of donker and Taal, and a phone's viewport, to see it in every look and language.
 */
const meta = {
  title: 'Onderdelen/Kamer met bots',
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <Screen>
        <Story />
      </Screen>
    ),
  ],
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

const nothing = () => undefined
const field = { width: 15, height: 15, winLength: 5 }

type Player = StateMessage['players'][number]
const anna: Player = { id: 'X', name: 'Anna', shape: 'cross', connected: true }
const bram: Player = { id: 'O', name: 'Bram', shape: 'circle', connected: true }
const bot = (id: string, shape: NonNullable<Player['shape']>, hard = true): Player => ({
  id,
  ai: hard ? { level: 'hard', character: 'attacker' } : { level: 'medium', character: 'balanced' },
  shape,
  connected: true,
})

function lobby(players: Player[], seats: number, you = 'X'): StateMessage {
  return { type: 'state', code: 'BRKT', you, field, seats, round: 0, players, moves: [] }
}

/** The lobby; with `open` it opens the first bot's row, the way the maker does. */
function Room({
  state,
  open = false,
  refused = null,
}: {
  state: StateMessage
  open?: boolean
  refused?: ErrorCode | null
}) {
  const wrapper = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open) wrapper.current?.querySelector<HTMLButtonElement>('.bot-row-button')?.click()
  }, [open])
  return (
    <div ref={wrapper} className="room">
      <Lobby state={state} send={nothing} refused={refused} />
    </div>
  )
}

/** The maker, with one bot and two seats where another can come. */
export const BotHere: Story = {
  name: 'Bot hier',
  render: () => <Room state={lobby([anna, bram, bot('3', 'heart')], 5)} />,
}

/** A bot's row open: how strong, its character, its shape and "Weghalen". */
export const OpenRow: Story = {
  name: 'Een bot instellen',
  render: () => <Room state={lobby([anna, bram, bot('3', 'heart')], 4)} open />,
}

/** Four bots is the most: no seat has "Bot hier" any more. */
export const FourBots: Story = {
  name: 'Vier bots',
  render: () => (
    <Room
      state={lobby(
        [
          anna,
          bram,
          bot('3', 'heart'),
          bot('4', 'star', false),
          bot('5', 'square'),
          bot('6', 'diamond', false),
        ],
        8,
      )}
    />
  ),
}

/** Alone with a bot: a seat stays free for a second person. */
export const SeatForPerson: Story = {
  name: 'Plek voor een tweede speler',
  render: () => <Room state={lobby([anna, bot('O', 'circle', false)], 3)} />,
}

/** Somebody took the seat just as the maker tapped "Bot hier". */
export const SeatTaken: Story = {
  name: 'Plek net bezet',
  render: () => <Room state={lobby([anna, bram], 4)} refused="seat-taken" />,
}

/** What Bram sees: the bot as text, and who adds the bots. */
export const ForTheOthers: Story = {
  name: 'Voor de anderen',
  render: () => <Room state={lobby([anna, bram, bot('3', 'heart')], 4, 'O')} />,
}

/** In the game: the bot thinks, and the line under the field says how it plays. */
export const BotThinking: Story = {
  name: 'Een bot denkt na',
  render: () => {
    const players = [anna, bram, bot('3', 'heart')]
    const config = roomConfig(0, ['cross', 'circle', 'heart'], field)
    return (
      <OnlineGame
        state={{
          ...lobby(players, 3),
          config: { ...config, players: [...config.players] },
          moves: [
            { player: 'cross', x: 7, y: 7 },
            { player: 'circle', x: 8, y: 6 },
            { player: 'heart', x: 6, y: 8 },
            { player: 'cross', x: 7, y: 8 },
            { player: 'circle', x: 8, y: 8 },
          ],
        }}
        send={nothing}
      />
    )
  },
}

export const WithTools: Story = {
  name: 'Met bom en gum',
  render: () => <Room state={{ ...lobby([anna, bram], 2), tools: true }} />,
}
