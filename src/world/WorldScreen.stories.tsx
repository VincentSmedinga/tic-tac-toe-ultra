import type { Meta, StoryObj } from '@storybook/react-vite'
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { WorldScreen } from './WorldScreen.tsx'
import { ME, sampleWorld } from './sample.ts'

/**
 * The world screen (issue #155): the map of 47 countries with your countries, the ones you can
 * attack and the bots', a bar, zoom buttons, a card for the chosen country and Lijst, and the same
 * screen for choosing the country you begin in. Use the toolbar's Thema, Licht of donker and Taal,
 * and the viewport for a phone; the screen is a layer over the whole story, as in the game. The
 * stories that choose a country or open Lijst press the buttons the way a player does.
 */
const meta = {
  title: 'Onderdelen/Wereld',
  component: WorldScreen,
  parameters: { layout: 'fullscreen' },
  args: { onClose: () => undefined },
} satisfies Meta<typeof WorldScreen>

export default meta
type Story = StoryObj<typeof meta>

/** Presses what `find` gives, the moment it is there (the map comes in a moment after the screen). */
function Pressing({ find, children }: { find: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const press = () => {
      const target = document.querySelector(find)
      if (!target || (target instanceof HTMLButtonElement && target.disabled)) return false
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      return true
    }
    if (press()) return
    const observer = new MutationObserver(() => {
      if (press()) observer.disconnect()
    })
    observer.observe(document.body, { childList: true, subtree: true, attributes: true })
    return () => {
      observer.disconnect()
    }
  }, [find])
  return <div ref={root}>{children}</div>
}

const playing = {
  mode: 'play',
  world: sampleWorld(['BEL']),
  me: ME,
  onAttack: () => undefined,
} as const

/** The start: zoomed in on the Netherlands and Belgium, with what can be attacked striped. */
export const Opening: Story = { args: playing }

/** On a phone: the bar across the top, the buttons down the right, the card across the bottom. */
export const Phone: Story = {
  args: playing,
  globals: { viewport: { value: 'phone', isRotated: false } },
  decorators: [
    (Story) => (
      <Pressing find='path.world-target[data-code="FRA"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** A country you can attack: how it plays, which of yours it borders, and the button. */
export const CanAttack: Story = {
  args: playing,
  decorators: [
    (Story) => (
      <Pressing find='path.world-target[data-code="FRA"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** A country you don't border yet: what to conquer first, and no button. */
export const FarAway: Story = {
  args: playing,
  decorators: [
    (Story) => (
      <Pressing find='path.world-land[data-code="POL"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** One of yours. */
export const Yours: Story = {
  args: playing,
  decorators: [
    (Story) => (
      <Pressing find='path.world-land[data-code="NLD"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** Later in a world: five countries won and a life lost. */
export const Further: Story = {
  args: {
    ...playing,
    world: sampleWorld(['BEL', 'LUX', 'FRA', 'CHE', 'ITA'], 1),
  },
}

/** Lijst: what you can attack, easiest first, the key, and what is yours. */
export const List: Story = {
  args: playing,
  decorators: [
    (Story) => (
      <Pressing find=".world-list-button">
        <Story />
      </Pressing>
    ),
  ],
}

/** The same screen where you choose the country you begin in. */
export const Choosing: Story = {
  args: {
    mode: 'choose',
    shape: 'cross',
    taken: [{ country: 'DEU', shape: 'circle', name: 'Sanne' }],
    onChoose: () => undefined,
  },
  decorators: [
    (Story) => (
      <Pressing find='path.world-land[data-code="NLD"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** Choosing: Lijst with every country by name; the one Sanne took can't be chosen. */
export const ChoosingList: Story = {
  args: {
    mode: 'choose',
    shape: 'cross',
    taken: [{ country: 'DEU', shape: 'circle', name: 'Sanne' }],
    onChoose: () => undefined,
  },
  decorators: [
    (Story) => (
      <Pressing find=".world-list-button">
        <Story />
      </Pressing>
    ),
  ],
}

/** The map is on its way: the bar and the buttons are there. */
export const Loading: Story = {
  args: { ...playing, load: () => new Promise(() => undefined) },
}

/** The map or the world can't load. */
export const Failed: Story = {
  args: {
    ...playing,
    load: () => Promise.reject(new Error('offline')),
    onRetry: () => undefined,
  },
}
