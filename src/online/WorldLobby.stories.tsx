import type { Meta, StoryObj } from '@storybook/react-vite'
import type { StateMessage } from '../../shared/protocol.ts'
import { seatId } from '../../shared/room.ts'
import { SHAPE_IDS } from '../../shared/shapes.ts'
import { WORLD_MAPS } from '../../shared/world/maps.ts'
import { nearbyStart } from '../../shared/world/rules.ts'
import type { MapId } from '../../shared/world/maps.ts'
import { Screen } from '../styleguide/Screen.tsx'
import { dominatingCountries } from './testCountries.ts'
import { WorldLobby } from './WorldLobby.tsx'

/**
 * The room of a world before it starts (issue #159): everybody chooses a shape and, with "Kies op
 * de kaart", the country they begin in. The small map and the list say who has which; the one who
 * made the room starts once everybody has both. Use the toolbar's Thema, Licht of donker and Taal.
 */
const meta = {
  title: 'Onderdelen/Kamer van een wereld',
  component: WorldLobby,
  parameters: { layout: 'padded' },
  args: { send: () => undefined, refused: null },
  decorators: [
    (Story) => (
      <Screen>
        <div className="room">
          <Story />
        </div>
      </Screen>
    ),
  ],
} satisfies Meta<typeof WorldLobby>

export default meta
type Story = StoryObj<typeof meta>

type Player = StateMessage['players'][number]
const anna: Player = { id: 'X', name: 'Anna', shape: 'cross', connected: true }
const sanne: Player = { id: 'O', name: 'Sanne', shape: 'circle', connected: true }
const ties: Player = { id: '3', name: 'Ties', shape: 'square', connected: true }

function lobby(
  players: Player[],
  countries: Record<string, string>,
  you = 'X',
  map: MapId = 'europe',
): StateMessage {
  return {
    type: 'state',
    code: 'BRKT',
    you,
    field: { width: 7, height: 7, winLength: 5 },
    seats: 3,
    round: 0,
    players,
    moves: [],
    lobby: { map, countries },
  }
}

/** Nobody has a country yet, and a seat is still free. */
export const Choosing: Story = { args: { state: lobby([anna, sanne], {}) } }

/** Two have chosen and Ties hasn't: the start button says what it waits for. */
export const WithCountries: Story = {
  args: { state: lobby([anna, sanne, ties], { X: 'NLD', O: 'ESP' }) },
}

/** Everybody has a shape and a country: the one who made the room can start the world. */
export const Ready: Story = {
  args: { state: lobby([anna, sanne, ties], { X: 'NLD', O: 'ESP', '3': 'POL' }) },
}

/** What the others see: no start button, and who they are waiting for. */
export const ForTheOthers: Story = {
  args: { state: lobby([anna, sanne, ties], { X: 'NLD', O: 'ESP', '3': 'POL' }, 'O') },
}

/** A room for a world in Asia (#182): the line and the small map say which map it is. */
export const AsiaWithCountries: Story = {
  args: { state: lobby([anna, sanne, ties], { X: 'JPN', O: 'IND' }, 'X', 'asia') },
}

/** A room for a world on Eurasia: countries of both halves, and the map's own line. */
export const EurasiaWithCountries: Story = {
  args: { state: lobby([anna, sanne, ties], { X: 'NLD', O: 'JPN' }, 'X', 'eurasia') },
}

/** Sixteen seats in a world on Eurasia (#281): all of them have a shape and a country, and the first can start. */
export const Sixteen: Story = {
  args: {
    state: (() => {
      const names = [
        'Anna',
        'Sanne',
        'Ties',
        'Bas',
        'Fenna',
        'Jelmer',
        'Marije',
        'Pieter',
        'Lisanne',
        'Thomas',
        'Geertje',
        'Sjoerd',
        'Aukje',
        'Douwe',
        'Wytske',
        'Nynke',
      ]
      const map = WORLD_MAPS.eurasia
      const starts: string[] = []
      for (const { code } of map) {
        if (starts.length < 16 && nearbyStart(map, code, starts) === null) starts.push(code)
      }
      const players: Player[] = names.map((name, index) => ({
        id: seatId(index),
        name,
        shape: SHAPE_IDS[index] ?? 'cross',
        connected: true,
      }))
      return {
        ...lobby(
          players,
          Object.fromEntries(starts.map((code, index) => [seatId(index), code])),
          'X',
          'eurasia',
        ),
        seats: 16,
      }
    })(),
  },
}

/** Somebody else was a moment earlier with the country you picked. */
export const CountryTaken: Story = {
  args: { state: lobby([anna, sanne], { O: 'ESP' }), refused: 'country-taken' },
}

/** The country you picked borders the country of another player (#258): the room said no. */
export const CountryNear: Story = {
  args: { state: lobby([anna, sanne], { O: 'DEU' }), refused: 'country-near' },
}

/**
 * Every country is somebody's or borders somebody's (#258), so the seat without a country has none
 * left to choose. More players than a room has seats, only to show the message.
 */
export const NoCountryLeft: Story = {
  args: {
    state: (() => {
      const countries = dominatingCountries()
      const others: Player[] = countries.map((_, index) => ({
        id: `p${String(index)}`,
        name: `Speler ${String(index + 1)}`,
        shape: 'circle',
        connected: true,
      }))
      return lobby(
        [anna, ...others],
        Object.fromEntries(countries.map((country, index) => [`p${String(index)}`, country])),
      )
    })(),
  },
}
