import type { Meta, StoryObj } from '@storybook/react-vite'
import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { worldOf } from './model.ts'
import { SANNE, sixteenView, TIES, togetherView, YOU } from './testApi.ts'
import { WorldScreen } from './WorldScreen.tsx'

/**
 * A world three people play together (issue #159): the bar says how many play and how many
 * countries each has, a line says who is there and whose countries are locked, and the countries
 * of the others have their shape's colour, hatched when their player is away. Use the toolbar's
 * Thema, Licht of donker and Taal, and the viewport for a phone.
 */
const meta = {
  title: 'Onderdelen/Wereld samen',
  component: WorldScreen,
  parameters: { layout: 'fullscreen' },
  args: { onClose: () => undefined },
} satisfies Meta<typeof WorldScreen>

export default meta
type Story = StoryObj<typeof meta>

/** Presses what `find` gives, the moment it is there (the map comes in a moment after the screen). */
function Pressing({ find, children }: { find: string; children: ReactNode }) {
  useEffect(() => {
    const press = () => {
      const target = document.querySelector(find)
      if (!target) return false
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      return true
    }
    if (press()) return
    const observer = new MutationObserver(() => {
      if (press()) observer.disconnect()
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
    }
  }, [find])
  return <>{children}</>
}

const pressing = (find: string) => [
  (Story: () => ReactNode) => (
    <Pressing find={find}>
      <Story />
    </Pressing>
  ),
]

const everybody = new Set([YOU, SANNE, TIES])
const playing = {
  mode: 'play',
  world: worldOf(togetherView()),
  me: YOU,
  present: everybody,
  onAttack: () => undefined,
} as const

/** Three players, all there: each with their countries in their colour and their shape on the first. */
export const ThreePlayers: Story = { args: playing }

/** Ties is away: the line says so, and Czechia is greyed out with a hatch. */
export const SomebodyAway: Story = { args: { ...playing, present: new Set([YOU, SANNE]) } }

/** Sanne attacks Belgium: the question takes the focus, with what happens if you do nothing. */
export const Challenge: Story = {
  args: {
    ...playing,
    challenge: { id: 'attack0000000001', country: 'BEL', attacker: SANNE },
    onDefend: () => undefined,
  },
  globals: { viewport: { value: 'phone', isRotated: false } },
}

/** You attacked France, and Sanne has a minute to decide: attacking waits. */
export const Deciding: Story = {
  args: { ...playing, waitingFor: 'Sanne' },
  decorators: pressing('path.world-target[data-code="FRA"]'),
}

/** Ties is playing against Poland: the card says so, and its button does nothing. */
export const Busy: Story = {
  args: {
    ...playing,
    world: worldOf(
      togetherView({
        fights: [
          { country: 'POL', attacker: TIES, defender: { kind: 'bot', country: 'POL' }, since: 1 },
        ],
      }),
    ),
  },
  decorators: pressing('path.world-land[data-code="POL"]'),
}

/** A country of a player who is away: it says whose it is, and that it is locked until they are back. */
export const Locked: Story = {
  args: { ...playing, present: new Set([YOU, SANNE]) },
  decorators: pressing('path.world-land[data-code="CZE"]'),
}

/** The connection is lost: the map stays, and attacking waits until it is back. */
export const ConnectionLost: Story = {
  args: { ...playing, lost: true },
  decorators: pressing('path.world-target[data-code="FRA"]'),
}

const sixteen = {
  mode: 'play',
  mapId: 'eurasia',
  world: worldOf(sixteenView()),
  me: YOU,
  onAttack: () => undefined,
} as const

/** Sixteen players on Eurasia (#281): the bar, the map and the colours of sixteen shapes. */
export const SixteenPlayers: Story = { args: sixteen }

/** The same on a phone: the bar still shows everybody, and nothing overflows. */
export const SixteenPlayersPhone: Story = {
  args: sixteen,
  globals: { viewport: { value: 'phone', isRotated: false } },
}

/** The card of a country of another of the sixteen: whose it is, as in a world of three. */
export const SixteenPlayersCard: Story = {
  args: sixteen,
  decorators: pressing(`path.world-land[data-code="${sixteenView().players[1]?.country ?? ''}"]`),
}

/** Lijst with sixteen players: who is where, and what you can attack. */
export const SixteenPlayersList: Story = {
  args: sixteen,
  decorators: pressing('.world-list-button'),
}

/** A bot defended Belgium for you while you were looking at the map, and lost it. */
export const WhileYouLooked: Story = {
  args: {
    ...playing,
    world: worldOf(
      togetherView({
        owners: {
          ...togetherView().owners,
          BEL: { kind: 'player', id: SANNE },
        },
      }),
    ),
    news: ['Sanne verovert België.'],
  },
}
