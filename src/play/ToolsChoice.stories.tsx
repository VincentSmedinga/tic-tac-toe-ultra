import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { CLASSIC_FIELD } from '../../shared/room.ts'
import { Screen } from '../styleguide/Screen.tsx'
import { ToolsChoice } from './ToolsChoice.tsx'
import { ToolsSaid } from './ToolsSaid.tsx'

const meta = {
  title: 'Onderdelen/Bom en gum kiezen',
  component: ToolsChoice,
  args: { value: false, field: { width: 15, height: 15, winLength: 5 }, onChange: () => undefined },
  decorators: [
    (Story) => (
      <Screen>
        <Story />
      </Screen>
    ),
  ],
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <ToolsChoice {...args} value={value} onChange={setValue} />
  },
} satisfies Meta<typeof ToolsChoice>

export default meta
type Story = StoryObj<typeof meta>

export const Off: Story = { name: 'Uit' }

export const On: Story = { name: 'Aan', args: { value: true } }

export const TooSmall: Story = { name: 'Veld te klein', args: { field: CLASSIC_FIELD } }

/** What the lobby and an invitation say. */
export const Said: Story = { name: 'Gemeld', render: () => <ToolsSaid /> }
