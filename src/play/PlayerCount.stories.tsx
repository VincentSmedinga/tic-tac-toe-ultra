import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { CLASSIC_FIELD, FIELD_PRESETS, maxPlayers, OUTLINE_FIELDS } from '../../shared/room.ts'
import { Screen } from '../styleguide/Screen.tsx'
import { PlayerCount } from './PlayerCount.tsx'

/**
 * "Aantal spelers" on the start screens (`/samen`, and a new room behind "Aanpassen"): from two up
 * to what the field takes (issue #135), and how many that is when it is fewer than twelve.
 */
const meta = {
  title: 'Onderdelen/Aantal spelers',
  component: PlayerCount,
  args: { id: 'player-count', value: 2, max: maxPlayers(CLASSIC_FIELD), onChange: () => undefined },
  decorators: [
    (Story) => (
      <Screen>
        <Story />
      </Screen>
    ),
  ],
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <PlayerCount {...args} value={value} onChange={setValue} />
  },
} satisfies Meta<typeof PlayerCount>

export default meta
type Story = StoryObj<typeof meta>

/** Classic 3 × 3 takes three players, and says so. */
export const Classic: Story = { name: 'Klassiek: hooguit drie', args: { value: 3 } }

/** The pyramid has 49 cells: nine players. */
export const Pyramid: Story = {
  name: 'Piramide: hooguit negen',
  args: { value: 9, max: maxPlayers(OUTLINE_FIELDS.pyramid) },
}

/** A big field takes twelve, the most there is: nothing is said. */
export const Big: Story = {
  name: 'Groot: twaalf',
  args: { value: 4, max: maxPlayers(FIELD_PRESETS[2] ?? CLASSIC_FIELD) },
}

/** A world on Europe or Asia takes eight, and says which map it is (#281). */
export const WorldEurope: Story = {
  name: 'Wereld in Europa: hooguit acht',
  args: { value: 8, max: 8, limitedBy: { map: 'europe' }, ceiling: 16 },
}

/** A world on Eurasia takes sixteen, the most there is: nothing is said. */
export const WorldEurasia: Story = {
  name: 'Wereld in Eurazië: zestien',
  args: { value: 12, max: 16, limitedBy: { map: 'eurasia' }, ceiling: 16 },
}
