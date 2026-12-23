import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { Screen } from '../styleguide/Screen.tsx'
import { WhoAreYou } from './WhoAreYou.tsx'

/** "Wie ben jij?" above Start on `/samen`: which player the device keeps the play style of, or nobody. */
const meta = {
  title: 'Onderdelen/Wie ben jij',
  component: WhoAreYou,
  args: { shapes: ['cross', 'circle'], value: null, onChange: () => undefined },
  decorators: [
    (Story) => (
      <Screen>
        <Story />
      </Screen>
    ),
  ],
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <WhoAreYou {...args} value={value} onChange={setValue} />
  },
} satisfies Meta<typeof WhoAreYou>

export default meta
type Story = StoryObj<typeof meta>

/** Nobody of us: the game is not kept. */
export const Nobody: Story = { name: 'Niemand van ons' }

/** The second player is chosen, as it was last time. */
export const Chosen: Story = { name: 'Speler 2', args: { value: 1 } }

/** Four players. */
export const Four: Story = {
  name: 'Vier spelers',
  args: { shapes: ['cross', 'circle', 'square', 'diamond'], value: 2 },
}
