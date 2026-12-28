import type { Meta, StoryObj } from '@storybook/react-vite'
import type { HouseApi } from '../house/api.ts'
import { Screen } from '../styleguide/Screen.tsx'
import type { RoomApi } from './api.ts'
import { StartScreen } from './StartScreen.tsx'

/**
 * The start screen's "Een nieuwe kamer starten" with its settings open: one game, or a world with
 * its map (#182), the players and the field. Nothing is asked of the server: no room or house to go
 * back to, and "Nieuwe kamer" makes none. Use the toolbar's Thema, Licht of donker and Taal, and a
 * phone's viewport.
 */
const meta = {
  title: 'Onderdelen/Beginscherm',
  component: StartScreen,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <Screen>
        <Story />
      </Screen>
    ),
  ],
} satisfies Meta<typeof StartScreen>

export default meta
type Story = StoryObj<typeof meta>

const never = () => new Promise<never>(() => undefined)
const api: RoomApi = { createRoom: never, roomExists: () => Promise.resolve(false) }
const houseApi: HouseApi = {
  createHouse: never,
  houseExists: () => Promise.resolve(false),
  houseGames: () => Promise.resolve([]),
}

/** Clicks the buttons one after the other, the page drawn again after each. */
async function clickAll(canvas: HTMLElement, ...selectors: string[]): Promise<void> {
  for (const selector of selectors) {
    canvas.querySelector<HTMLElement>(selector)?.click()
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

const adjust = '.start button.adjust'
// "Wat spelen jullie?": Eén spel, then Wereld.
const worldMode = '#create-options .field-presets button:nth-child(2)'
const asiaTile = '#create-options .map-tile:nth-child(2)'

/** The settings of a new room with Wereld chosen: the tiles "Kaart", Europa first. */
export const World: Story = {
  name: 'Een nieuwe kamer: een wereld',
  args: { api, houseApi },
  play: async ({ canvasElement }) => {
    await clickAll(canvasElement, adjust, worldMode)
  },
}

/** Wereld with "Makkelijkere wereld" ticked, under the tiles: the label and its hint. */
export const WorldEasier: Story = {
  name: 'Een nieuwe kamer: een makkelijkere wereld',
  args: { api, houseApi },
  play: async ({ canvasElement }) => {
    await clickAll(canvasElement, adjust, worldMode, '#create-options .easier-choice input')
  },
}

/** Azië chosen: the line above the settings says the map ("Wereld · Azië · 2 spelers · …"). */
export const WorldInAsia: Story = {
  name: 'Een nieuwe kamer: een wereld in Azië',
  args: { api, houseApi },
  play: async ({ canvasElement }) => {
    await clickAll(canvasElement, adjust, worldMode, asiaTile)
  },
}
