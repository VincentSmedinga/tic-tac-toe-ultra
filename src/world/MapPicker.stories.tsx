import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { Screen } from '../styleguide/Screen.tsx'
import { loadWorldMap } from './loadMap.ts'
import { MapPicker } from './MapPicker.tsx'

/**
 * "Kaart" at the top of Nieuwe wereld (issue #181): three tiles, one per map, side by side, the chosen one
 * with a thick edge. Use the toolbar's Thema, Licht of donker and Taal, and the viewport for a phone.
 */
const meta = {
  title: 'Onderdelen/Kaart kiezen',
  component: MapPicker,
  args: { value: 'europe', onChange: () => undefined, load: loadWorldMap },
  decorators: [
    (Story) => (
      <Screen>
        <Story />
      </Screen>
    ),
  ],
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <MapPicker value={value} onChange={setValue} load={args.load} />
  },
} satisfies Meta<typeof MapPicker>

export default meta
type Story = StoryObj<typeof meta>

/** Europa chosen, as Nieuwe wereld begins. */
export const Europe: Story = { name: 'Europa gekozen' }

/** Azië chosen. */
export const Asia: Story = { name: 'Azië gekozen', args: { value: 'asia' } }

/** Eurazië chosen. */
export const Eurasia: Story = { name: 'Eurazië gekozen', args: { value: 'eurasia' } }

/** On a phone the three tiles stay side by side. */
export const Phone: Story = {
  name: 'Op een telefoon',
  args: { value: 'asia' },
  globals: { viewport: { value: 'phone', isRotated: false } },
}
