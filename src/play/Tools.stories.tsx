import type { Meta, StoryObj } from '@storybook/react-vite'
import { userEvent, waitFor } from 'storybook/test'
import { setAnimations } from '../motion/preference.ts'
import { Screen } from '../styleguide/Screen.tsx'
import { LocalPlay } from './LocalPlay.tsx'

/**
 * Using the eraser and the bomb on the field: picking one up, aiming and confirming, and what is
 * seen after: the removal playing and then the ghosts. Every story
 * plays its first moves itself; carry on by hand. Use the toolbar's Thema, Licht of donker and
 * Taal, and a phone's viewport.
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

/** The buttons by where they are and not by their words, so a story plays in every language. */
const BUTTONS = {
  eraser: '.tool-button:nth-of-type(1)',
  bomb: '.tool-button:nth-of-type(2)',
  confirm: '.tool-confirm',
}

/** Plays the opening, then presses the buttons and cells in turn. */
function showing(...steps: (keyof typeof BUTTONS | number)[]): Story {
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
      const user = userEvent.setup()
      for (const step of [...OPENING, ...steps]) {
        const selector =
          typeof step === 'number' ? `[data-index="${step.toString()}"]` : BUTTONS[step]
        const target = await waitFor(() => {
          const found = canvasElement.querySelector<HTMLElement>(selector)
          if (!found) throw new Error(`nothing at ${selector}`)
          return found
        })
        await user.click(target)
      }
    },
  }
}

export const Eraser: Story = { name: 'Gum gepakt', ...showing('eraser') }
export const EraserAimed: Story = { name: 'Gum gericht', ...showing('eraser', 8) }
export const Bomb: Story = { name: 'Bom gepakt', ...showing('bomb') }
export const BombAimed: Story = { name: 'Bom gericht', ...showing('bomb', 8) }
export const Corner: Story = { name: 'Bom in de hoek', ...showing('bomb', 0) }
export const Dropped: Story = {
  name: 'Na de bom',
  ...showing('bomb', 8, 'confirm'),
}
export const Erased: Story = {
  name: 'Na de gum',
  ...showing('eraser', 8, 'confirm'),
}
/** The animations off, or less motion: the pawns only fade into their ghosts. */
export const Faded: Story = {
  name: 'Na de bom, zonder beweging',
  ...showing('bomb', 8, 'confirm'),
  beforeEach: () => {
    setAnimations(false)
    return () => {
      setAnimations(true)
    }
  },
}
