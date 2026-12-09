import type { Meta, StoryObj } from '@storybook/react-vite'
import { useEffect, useRef, useState } from 'react'
import type { Move } from '../../shared/game/index.ts'
import type { StateMessage } from '../../shared/protocol.ts'
import { roomConfig } from '../../shared/room.ts'
import { Screen } from '../styleguide/Screen.tsx'
import { OnlineGame } from './OnlineGame.tsx'
import type { StartedState } from './started.ts'

/**
 * The guests of a room made by a house (issue #97): the row of who watches by the board, the
 * notice when somebody comes to watch, a guest's own view with "Stoppen met kijken", the invitation to play from the next round, and somebody who
 * plays from the next round. Use the toolbar's Thema, Licht of donker and Taal, and a phone's
 * viewport, to see it in every look and language.
 */
const meta = {
  title: 'Onderdelen/Gasten',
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

type Guests = NonNullable<StateMessage['guests']>

const some: Move[] = [
  { player: 'cross', x: 1, y: 1 },
  { player: 'fort', x: 0, y: 0 },
  { player: 'cross', x: 2, y: 1 },
]

/** Anna (cross) and Opa (fort) play on 5 × 5, as `you` sees it, with these guests. */
function room(you: string, guests: Guests, next = false): StartedState {
  const config = roomConfig(0, ['cross', 'fort'], { width: 5, height: 5, winLength: 4 })
  return {
    type: 'state',
    code: 'BCDF',
    you,
    field: { width: 5, height: 5, winLength: 4 },
    seats: next ? 3 : 2,
    round: 0,
    players: [
      { id: 'X', name: 'Anna', shape: 'cross', connected: true },
      { id: 'O', name: 'Opa', shape: 'fort', connected: true },
      ...(next ? [{ id: '3', name: 'Bas', shape: 'star' as const, connected: true }] : []),
    ],
    config: { ...config, players: [...config.players] },
    moves: some,
    house: '482915',
    guests,
  }
}

const watching: Guests = [
  { id: 'g1', name: 'Bas', shape: 'star' },
  { id: 'g2', name: 'Oma', shape: 'heart', invited: true },
  { id: 'g3', name: 'Cor' },
]

/** The game of a room; with `open` its full screen mode is switched on at once. */
function Watched({ state, open = false }: { state: StartedState; open?: boolean }) {
  const wrapper = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open) wrapper.current?.querySelector<HTMLButtonElement>('.play-mode-button')?.click()
  }, [open])
  return (
    <div ref={wrapper}>
      <OnlineGame state={state} send={() => undefined} />
    </div>
  )
}

/** The one who made the room sees the guests, and can invite one with a shape for the next round. */
export const Row: Story = {
  name: 'Rij van gasten',
  render: () => <Watched state={room('X', watching)} />,
}

/** Watching a game whose guests change: Cor comes in a moment after the screen opened. */
function Arriving() {
  const [guests, setGuests] = useState<Guests>(watching.slice(0, 2))
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setGuests(watching)
    }, 500)
    return () => {
      window.clearTimeout(timer)
    }
  }, [])
  return <Watched state={room('O', guests)} />
}

/**
 * Somebody comes to watch: "Cor kijkt mee" shows for five seconds (`ARRIVAL_MS`). Choose the story
 * again to see it once more.
 */
export const Arrived: Story = {
  name: 'Er komt iemand kijken',
  render: () => <Arriving />,
}

/** A player who didn't make the room sees the guests, without inviting. */
export const RowForPlayer: Story = {
  name: 'Rij van gasten voor een speler',
  render: () => <Watched state={room('O', watching)} />,
}

/** A guest watches: the board can't be played on, and stopping is possible at any time. */
export const Guest: Story = {
  name: 'Je kijkt mee',
  render: () => <Watched state={room('g3', watching)} />,
}

/** The one who made the room invited this guest to play from the next round. */
export const Invited: Story = {
  name: 'Uitnodiging voor een gast',
  render: () => <Watched state={room('g2', watching)} />,
}

/** Bas said yes and plays from the next round on, and everybody sees so. */
export const NextRound: Story = {
  name: 'Speelt mee vanaf de volgende ronde',
  render: () => <Watched state={room('X', watching.slice(1), true)} />,
}

/** The row of the guests stays in view on the full screen. */
export const FullScreen: Story = {
  name: 'Gasten op volledig scherm',
  render: () => <Watched state={room('X', watching)} open />,
}
