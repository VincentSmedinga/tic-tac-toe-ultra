import type { Meta, StoryObj } from '@storybook/react-vite'
import { userEvent, within } from 'storybook/test'
import { Screen } from '../styleguide/Screen.tsx'
import { LocalPlay } from './LocalPlay.tsx'

/**
 * Using the eraser and the bomb on the field: picking one up, aiming and confirming. Every story
 * plays its first moves itself; carry on by hand. Use the toolbar's Thema, Licht of donker and
 * Taal, and a phone's viewport. The words the stories click are Dutch.
 */
const meta = {
  title: 'Onderdelen/Bom en gum gebruiken',
  parameters: { layout: 'fullscreen' },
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

/** The cells of a 7 × 7 field, by index: the cross in the corner and next to it, the circle between. */
const OPENING = [0, 8, 1, 9]

/** Plays the opening, then presses the buttons and cells in turn. */
function showing(...steps: (string | number)[]): Story {
  return {
    render: () => (
      <LocalPlay
        shapes={['cross', 'circle']}
        field={{ width: 7, height: 7, winLength: 5 }}
        tools
        onChooseAgain={() => undefined}
      />
    ),
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement)
      const user = userEvent.setup()
      for (const step of [...OPENING, ...steps]) {
        const target =
          typeof step === 'number'
            ? canvasElement.querySelector<HTMLElement>(`[data-index="${step.toString()}"]`)
            : await canvas.findByRole('button', { name: step })
        if (target) await user.click(target)
      }
    },
  }
}

export const Eraser: Story = { name: 'Gum gepakt', ...showing('Gum gebruiken') }
export const EraserAimed: Story = { name: 'Gum gericht', ...showing('Gum gebruiken', 8) }
export const Bomb: Story = { name: 'Bom gepakt', ...showing('Bom gebruiken') }
export const BombAimed: Story = { name: 'Bom gericht', ...showing('Bom gebruiken', 8) }
export const Corner: Story = { name: 'Bom in de hoek', ...showing('Bom gebruiken', 0) }
export const Dropped: Story = {
  name: 'Na de bom',
  ...showing('Bom gebruiken', 8, 'Laat vallen'),
}
