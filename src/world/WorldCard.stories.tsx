import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import '../online/Online.css'
import './WorldScreen.css'
import { WorldCard } from './WorldCard.tsx'

/**
 * The card of a country you can attack (issue #262): the two shapes its bot plays with, the first
 * large and the second smaller, and when the second is played. Use the toolbar's Thema, Licht of
 * donker and Taal.
 */
const meta = {
  title: 'Onderdelen/Wereld kaartje met vormen',
  component: WorldCard,
  parameters: { layout: 'padded' },
  args: {
    field: { width: 7, height: 7, winLength: 5 },
    onClose: fn(),
    onAttack: fn(),
    onStart: fn(),
    info: { kind: 'attack', borders: ['BEL', 'DEU'] },
  },
} satisfies Meta<typeof WorldCard>

export default meta
type Story = StoryObj<typeof meta>

/** France: the heart, and the fort when you play the heart. */
export const France: Story = {
  args: {
    code: 'FRA',
    state: {
      code: 'FRA',
      level: 'medium',
      character: 'wild',
      holder: { kind: 'bot', country: 'FRA' },
      open: true,
      blocked: null,
    },
  },
}

/** Luxembourg, which France took: it plays with France's shapes. */
export const TakenByFrance: Story = {
  args: {
    code: 'LUX',
    state: {
      code: 'LUX',
      level: 'medium',
      character: 'wild',
      holder: { kind: 'bot', country: 'FRA' },
      open: true,
      blocked: null,
    },
  },
}
