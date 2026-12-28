import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MapId } from '../../shared/world/maps.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import type { HouseApi } from '../house/api.ts'
import { realGeometry } from '../world/testMap.ts'
import type { RoomApi } from './api.ts'
import {
  getLastHouse,
  getLastRoom,
  getRoomChoice,
  setRoomChoice,
  setLastHouse,
  setLastRoom,
  setName,
} from './identity.ts'
import { StartScreen } from './StartScreen.tsx'

/** The players and the field are behind the line that says what the room is made with. */
const load = (id: MapId) => Promise.resolve(realGeometry(id))

async function openOptions(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /Aanpassen|Change|Oanpasse/ }))
}

function fakeApi(overrides: Partial<RoomApi> = {}): RoomApi {
  return {
    createRoom: vi.fn(() => Promise.resolve('BCDF')),
    roomExists: vi.fn(() => Promise.resolve(true)),
    ...overrides,
  }
}

function fakeHouseApi(overrides: Partial<HouseApi> = {}): HouseApi {
  return {
    createHouse: vi.fn(() => Promise.resolve('123456')),
    houseExists: vi.fn(() => Promise.resolve(true)),
    houseGames: vi.fn(() => Promise.resolve([])),
    ...overrides,
  }
}

beforeEach(() => {
  window.history.pushState(null, '', '/')
})

afterEach(() => {
  window.localStorage.clear()
})

describe('StartScreen', () => {
  describe('a room this browser is still in', () => {
    it('offers the way back to it, first of all', async () => {
      setLastRoom('BCDF')
      render(<StartScreen api={fakeApi()} />)
      const card = await screen.findByRole('region', { name: 'Je speelt nog mee' })
      const link = within(card).getByRole('link', { name: 'Terug naar kamer BCDF' })
      expect(link).toHaveAttribute('href', '/kamer/BCDF')
    })

    it('goes back to the room when it is followed', async () => {
      setLastRoom('BCDF')
      render(<StartScreen api={fakeApi()} />)
      await userEvent
        .setup()
        .click(await screen.findByRole('link', { name: 'Terug naar kamer BCDF' }))
      expect(window.location.pathname).toBe('/kamer/BCDF')
    })

    it('offers nothing when there is no room to go back to', () => {
      render(<StartScreen api={fakeApi()} />)
      expect(screen.queryByRole('region', { name: 'Je speelt nog mee' })).not.toBeInTheDocument()
    })

    it('offers nothing, and forgets the room, when it no longer exists', async () => {
      setLastRoom('BCDF')
      const api = fakeApi({ roomExists: vi.fn(() => Promise.resolve(false)) })
      render(<StartScreen api={api} />)
      await vi.waitFor(() => {
        expect(getLastRoom()).toBeNull()
      })
      expect(screen.queryByRole('region', { name: 'Je speelt nog mee' })).not.toBeInTheDocument()
    })

    it('offers nothing, but keeps the room, when the server cannot be asked', async () => {
      setLastRoom('BCDF')
      const roomExists = vi.fn(() => Promise.reject(new Error('offline')))
      render(<StartScreen api={fakeApi({ roomExists })} />)
      await vi.waitFor(() => {
        expect(roomExists).toHaveBeenCalledWith('BCDF')
      })
      expect(screen.queryByRole('region', { name: 'Je speelt nog mee' })).not.toBeInTheDocument()
      expect(getLastRoom()).toBe('BCDF')
    })
  })

  it('shows one main action, with the way to join and the way to play on one screen', () => {
    render(<StartScreen api={fakeApi()} />)
    const create = within(screen.getByRole('region', { name: 'Een nieuwe kamer starten' }))
    expect(create.getByRole('button', { name: 'Nieuwe kamer' })).toBeVisible()
    const join = within(screen.getByRole('region', { name: 'Meedoen met een code' }))
    expect(join.getByRole('button', { name: 'Meedoen' })).toBeVisible()
    expect(screen.getByLabelText('Code van de kamer of het huis')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Samen op één scherm' })).toHaveAttribute(
      'href',
      '/samen',
    )
    expect(screen.getByRole('link', { name: 'Tegen een bot' })).toHaveAttribute('href', '/bot')
  })

  it('has no name field: the name is on the settings page, and a line says whose it is', () => {
    setName('Anna')
    render(<StartScreen api={fakeApi()} />)
    expect(screen.queryByLabelText('Je naam (hoeft niet)')).not.toBeInTheDocument()
    expect(screen.getByText(/Je speelt als Anna\./)).toBeVisible()
    expect(screen.getByRole('link', { name: 'Wijzig je naam' })).toHaveAttribute(
      'href',
      '/instellingen',
    )
  })

  it('ends with a line to the page about the game', () => {
    render(<StartScreen api={fakeApi()} />)
    expect(screen.getByRole('link', { name: 'Hoe werkt het spel?' })).toHaveAttribute(
      'href',
      '/info',
    )
  })

  it('asks for the name on the settings page while there is none', () => {
    render(<StartScreen api={fakeApi()} />)
    expect(screen.getByRole('link', { name: 'Voeg je naam toe' })).toHaveAttribute(
      'href',
      '/instellingen',
    )
  })

  it('says so when the address of a room was no code', () => {
    render(<StartScreen notice="bad-code" api={fakeApi()} />)
    expect(
      within(screen.getByRole('region', { name: 'Meedoen met een code' })).getByRole('alert'),
    ).toHaveTextContent('Dat is geen geldige code')
  })

  describe('a new room', () => {
    it('makes a room and goes to the room', async () => {
      const api = fakeApi()
      const user = userEvent.setup()
      render(<StartScreen api={api} />)
      await user.click(screen.getByRole('button', { name: 'Nieuwe kamer' }))

      await vi.waitFor(() => {
        expect(window.location.pathname).toBe('/kamer/BCDF')
      })
      expect(api.createRoom).toHaveBeenCalledOnce()
    })

    it('says what the room is made with, and keeps the players and the field behind Aanpassen', async () => {
      render(<StartScreen api={fakeApi()} />)
      const adjust = screen.getByRole('button', {
        name: /2 spelers · 3 × 3, drie op een rij · Aanpassen/,
      })
      expect(adjust).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('group', { name: 'Veld' })).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Aantal spelers')).not.toBeInTheDocument()

      await userEvent.setup().click(adjust)
      expect(adjust).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByRole('group', { name: 'Veld' })).toBeVisible()
      expect(screen.getByLabelText('Aantal spelers')).toBeVisible()
    })

    it('makes the next room with what the last one was made with', async () => {
      const user = userEvent.setup()
      const { unmount } = render(<StartScreen api={fakeApi()} />)
      await openOptions(user)
      await user.click(screen.getByRole('button', { name: /Groter/ }))
      await user.selectOptions(screen.getByLabelText('Aantal spelers'), '4')
      expect(getRoomChoice()).toEqual({
        players: 4,
        field: { width: 7, height: 7, winLength: 5 },
      })
      unmount()

      const api = fakeApi()
      render(<StartScreen api={api} />)
      expect(
        screen.getByRole('button', { name: /4 spelers · 7 × 7, vijf op een rij · Aanpassen/ }),
      ).toBeVisible()
      await user.click(screen.getByRole('button', { name: 'Nieuwe kamer' }))
      expect(api.createRoom).toHaveBeenCalledWith({ width: 7, height: 7, winLength: 5, players: 4 })
    })

    it('starts classic again when what was kept is no good', () => {
      window.localStorage.setItem('tic-tac-toe-ultra.new-room', '{"players":99,"field":{}}')
      render(<StartScreen api={fakeApi()} />)
      expect(getRoomChoice()).toBeNull()
      expect(screen.getByRole('button', { name: /2 spelers · 3 × 3/ })).toBeVisible()
    })

    it('is a classic room unless another field is chosen', async () => {
      const api = fakeApi()
      render(<StartScreen api={api} />)
      await userEvent.setup().click(screen.getByRole('button', { name: 'Nieuwe kamer' }))
      expect(api.createRoom).toHaveBeenCalledWith({ width: 3, height: 3, winLength: 3, players: 2 })
    })

    it('makes a room with bom en gum, says so and remembers it', async () => {
      const api = fakeApi()
      const user = userEvent.setup()
      render(<StartScreen api={api} />)
      await openOptions(user)
      await user.click(screen.getByRole('button', { name: /Groter/ }))
      await user.click(screen.getByRole('button', { name: 'Aan' }))
      expect(
        screen.getByRole('button', { name: /vijf op een rij · met bom en gum · Aanpassen/ }),
      ).toBeVisible()
      expect(getRoomChoice()).toMatchObject({ tools: true })
      await user.click(screen.getByRole('button', { name: 'Nieuwe kamer' }))
      expect(api.createRoom).toHaveBeenCalledWith({
        width: 7,
        height: 7,
        winLength: 5,
        players: 2,
        tools: true,
      })
    })

    it.each([
      ['en', /five in a row · with bomb and eraser · Change/],
      ['fy', /fiif op in rige · mei bom en gom · Oanpasse/],
    ] as const)('says a room will have bom en gum in %s', (language, line) => {
      setLanguage(language)
      setRoomChoice({ players: 2, field: { width: 7, height: 7, winLength: 5 }, tools: true })
      render(<StartScreen api={fakeApi()} />)
      expect(screen.getByRole('button', { name: line })).toBeVisible()
      expect(dutchLeaks(language)).toEqual([])
    })

    it('keeps bom en gum for a bigger field, and offers none for a world', async () => {
      const api = fakeApi()
      const user = userEvent.setup()
      render(<StartScreen api={api} />)
      await openOptions(user)
      await user.click(screen.getByRole('button', { name: /Groter/ }))
      await user.click(screen.getByRole('button', { name: 'Aan' }))
      await user.click(screen.getByRole('button', { name: /Klassiek/ }))
      expect(screen.queryByRole('button', { name: /met bom en gum/ })).toBeNull()
      await user.click(screen.getByRole('button', { name: 'Wereld' }))
      expect(screen.queryByRole('group', { name: 'Bom en gum' })).toBeNull()
      await user.click(screen.getByRole('button', { name: 'Eén spel' }))
      expect(screen.getByRole('button', { name: 'Aan' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('makes a room for a world: on a field a world takes, with at most eight players', async () => {
      const api = fakeApi()
      const user = userEvent.setup()
      render(<StartScreen api={api} />)
      await openOptions(user)
      const card = within(screen.getByRole('region', { name: 'Een nieuwe kamer starten' }))
      const mode = within(card.getByRole('group', { name: 'Wat wil je spelen?' }))
      expect(mode.getByRole('button', { name: 'Eén spel' })).toHaveAttribute('aria-pressed', 'true')
      await user.click(mode.getByRole('button', { name: 'Wereld' }))
      // The classic field is too small for a world: it becomes 7 × 7, and the small ones are gone.
      expect(
        screen.getByRole('button', {
          name: /Wereld · Europa · 2 spelers · 7 × 7, vijf op een rij · Aanpassen/,
        }),
      ).toBeVisible()
      expect(card.queryByRole('button', { name: /Klassiek/ })).toBeNull()
      await user.click(card.getByRole('button', { name: 'Nieuwe kamer' }))
      expect(api.createRoom).toHaveBeenCalledWith({
        width: 7,
        height: 7,
        winLength: 5,
        players: 2,
        world: true,
        map: 'europe',
      })
      // The choice is remembered, and Eén spel makes a room for a game again.
      expect(getRoomChoice()).toMatchObject({ world: true })
      await user.click(mode.getByRole('button', { name: 'Eén spel' }))
      expect(getRoomChoice()).toEqual({ players: 2, field: { width: 7, height: 7, winLength: 5 } })
    })

    it('makes a room for a world in Asia with the tiles "Kaart", and says the map (#182)', async () => {
      const api = fakeApi()
      const user = userEvent.setup()
      render(<StartScreen api={api} loadMap={load} />)
      await openOptions(user)
      const card = within(screen.getByRole('region', { name: 'Een nieuwe kamer starten' }))
      // The tiles are only there for a world.
      expect(card.queryByRole('group', { name: 'Kaart' })).toBeNull()
      await user.click(card.getByRole('button', { name: 'Wereld' }))
      const maps = within(card.getByRole('group', { name: 'Kaart' }))
      // Europa first, every time.
      expect(maps.getByRole('button', { name: 'Europa 47 landen' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await user.click(maps.getByRole('button', { name: 'Azië 48 landen' }))
      expect(maps.getByRole('button', { name: 'Azië 48 landen' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      expect(maps.getByRole('button', { name: 'Europa 47 landen' })).toHaveAttribute(
        'aria-pressed',
        'false',
      )
      expect(
        screen.getByRole('button', {
          name: /^Wereld · Azië · 2 spelers · 7 × 7, vijf op een rij · Aanpassen/,
        }),
      ).toBeVisible()
      await user.click(card.getByRole('button', { name: 'Nieuwe kamer' }))
      // Not ticked: nothing about it is sent.
      expect(api.createRoom).toHaveBeenCalledWith({
        width: 7,
        height: 7,
        winLength: 5,
        players: 2,
        world: true,
        map: 'asia',
      })
    })

    it('makes a room for an easier world only when it is ticked, and offers it only for a world', async () => {
      const api = fakeApi()
      const user = userEvent.setup()
      render(<StartScreen api={api} loadMap={load} />)
      await openOptions(user)
      const card = within(screen.getByRole('region', { name: 'Een nieuwe kamer starten' }))
      expect(card.queryByRole('checkbox', { name: 'Makkelijkere wereld' })).toBeNull()
      await user.click(card.getByRole('button', { name: 'Wereld' }))
      const box = card.getByRole('checkbox', { name: 'Makkelijkere wereld' })
      expect(box).not.toBeChecked()
      expect(box).toHaveAccessibleDescription('De Moeilijke landen spelen als Gemiddelde landen.')
      await user.click(box)
      await user.click(card.getByRole('button', { name: 'Nieuwe kamer' }))
      expect(api.createRoom).toHaveBeenCalledWith({
        width: 7,
        height: 7,
        winLength: 5,
        players: 2,
        world: true,
        map: 'europe',
        easier: true,
      })
    })

    it.each([
      ['en', 'World', 'Easier world', 'The Hard countries play as Medium ones.'],
      ['fy', 'Wrâld', 'Makliker wrâld', 'De Dreeche lannen spylje as Gemiddelde lannen.'],
    ] as const)('offers the tick for a world in %s', async (language, world, label, hint) => {
      setLanguage(language)
      const user = userEvent.setup()
      render(<StartScreen api={fakeApi()} loadMap={load} />)
      await openOptions(user)
      await user.click(screen.getByRole('button', { name: world }))
      expect(screen.getByRole('checkbox', { name: label })).toHaveAccessibleDescription(hint)
      expect(dutchLeaks(language)).toEqual([])
    })

    it('makes a room for a world on Eurasia with a third tile, Europa still first', async () => {
      const api = fakeApi()
      const user = userEvent.setup()
      render(<StartScreen api={api} loadMap={load} />)
      await openOptions(user)
      const card = within(screen.getByRole('region', { name: 'Een nieuwe kamer starten' }))
      await user.click(card.getByRole('button', { name: 'Wereld' }))
      const maps = within(card.getByRole('group', { name: 'Kaart' }))
      expect(maps.getAllByRole('button').map((tile) => tile.textContent)).toEqual([
        'Europa 47 landen',
        'Azië 48 landen',
        'Eurazië 93 landen',
      ])
      await user.click(maps.getByRole('button', { name: 'Eurazië 93 landen' }))
      expect(
        screen.getByRole('button', {
          name: /^Wereld · Eurazië · 2 spelers · 7 × 7, vijf op een rij · Aanpassen/,
        }),
      ).toBeVisible()
      await user.click(card.getByRole('button', { name: 'Nieuwe kamer' }))
      expect(api.createRoom).toHaveBeenCalledWith(expect.objectContaining({ map: 'eurasia' }))
    })

    it('offers up to eight players in a world on Europe and Asia and sixteen on Eurasia (#281)', async () => {
      const api = fakeApi()
      const user = userEvent.setup()
      render(<StartScreen api={api} loadMap={load} />)
      await openOptions(user)
      const card = within(screen.getByRole('region', { name: 'Een nieuwe kamer starten' }))
      await user.click(card.getByRole('button', { name: 'Wereld' }))
      const count = () => [...screen.getByLabelText('Aantal spelers').querySelectorAll('option')]
      // 7 × 7 takes nine players in a game: a world's players don't depend on the field.
      expect(
        count()
          .map((option) => option.value)
          .at(-1),
      ).toBe('8')
      expect(screen.getByText('Een wereld in Europa heeft ten hoogste 8 spelers.')).toBeVisible()
      const maps = within(card.getByRole('group', { name: 'Kaart' }))
      await user.click(maps.getByRole('button', { name: 'Eurazië 93 landen' }))
      expect(
        count()
          .map((option) => option.value)
          .at(-1),
      ).toBe('16')
      expect(screen.queryByText(/heeft ten hoogste/)).toBeNull()
      await user.selectOptions(screen.getByLabelText('Aantal spelers'), '16')
      await user.click(card.getByRole('button', { name: 'Nieuwe kamer' }))
      expect(api.createRoom).toHaveBeenCalledWith(
        expect.objectContaining({ map: 'eurasia', players: 16, world: true }),
      )
      // Back to a map that takes eight brings the number down, and says why.
      await user.click(maps.getByRole('button', { name: 'Azië 48 landen' }))
      expect(screen.getByLabelText('Aantal spelers')).toHaveValue('8')
      expect(screen.getByText('Een wereld in Azië heeft ten hoogste 8 spelers.')).toBeVisible()
      // A game keeps twelve at most.
      await user.click(card.getByRole('button', { name: 'Eén spel' }))
      expect(count().length).toBeLessThanOrEqual(11)
    })

    it('has the field to choose in the card of the new room, and makes the room with it', async () => {
      const api = fakeApi()
      const user = userEvent.setup()
      render(<StartScreen api={api} />)
      await openOptions(user)
      const card = within(screen.getByRole('region', { name: 'Een nieuwe kamer starten' }))
      expect(card.getByRole('group', { name: 'Veld' })).toBeVisible()

      await user.click(card.getByRole('button', { name: /Groter/ }))
      await user.click(card.getByRole('button', { name: 'Nieuwe kamer' }))
      expect(api.createRoom).toHaveBeenCalledWith({ width: 7, height: 7, winLength: 5, players: 2 })
    })

    it('makes a room for as many people as are chosen, two being what it is', async () => {
      const api = fakeApi()
      const user = userEvent.setup()
      render(<StartScreen api={api} />)
      await openOptions(user)
      expect(screen.getByLabelText('Aantal spelers')).toHaveValue('2')
      await user.click(screen.getByRole('button', { name: /^Groter/ }))
      await user.selectOptions(screen.getByLabelText('Aantal spelers'), '5')
      await user.click(screen.getByRole('button', { name: 'Nieuwe kamer' }))
      expect(api.createRoom).toHaveBeenCalledWith({
        width: 7,
        height: 7,
        winLength: 5,
        players: 5,
      })
    })

    it('offers two to three players on the classic field, and says that is the most', async () => {
      render(<StartScreen api={fakeApi()} />)
      await openOptions(userEvent.setup())
      const count = screen.getByLabelText('Aantal spelers')
      expect([...count.querySelectorAll('option')].map((option) => option.value)).toEqual([
        '2',
        '3',
      ])
      expect(count).toHaveAccessibleDescription('Op dit veld kunnen hooguit 3 spelers.')
    })

    it('makes the number of players the most a smaller field takes', async () => {
      const api = fakeApi()
      const user = userEvent.setup()
      render(<StartScreen api={api} />)
      await openOptions(user)
      await user.click(screen.getByRole('button', { name: /^Groter/ }))
      await user.selectOptions(screen.getByLabelText('Aantal spelers'), '7')
      await user.click(screen.getByRole('button', { name: /^Klassiek/ }))
      expect(screen.getByLabelText('Aantal spelers')).toHaveValue('3')
      await user.click(screen.getByRole('button', { name: 'Nieuwe kamer' }))
      expect(api.createRoom).toHaveBeenCalledWith({ width: 3, height: 3, winLength: 3, players: 3 })
    })

    it('offers two to twelve players on a big field, and says nothing of a limit', async () => {
      const user = userEvent.setup()
      render(<StartScreen api={fakeApi()} />)
      await openOptions(user)
      await user.click(screen.getByRole('button', { name: /^Groot/ }))
      const options = [...screen.getByLabelText('Aantal spelers').querySelectorAll('option')]
      expect(screen.queryByText(/hooguit/)).not.toBeInTheDocument()
      expect(options.map((option) => option.value)).toEqual([
        '2',
        '3',
        '4',
        '5',
        '6',
        '7',
        '8',
        '9',
        '10',
        '11',
        '12',
      ])
    })

    it('says that a bigger field is nicer with more than two players, while the field is classic', async () => {
      render(<StartScreen api={fakeApi()} />)
      const user = userEvent.setup()
      await openOptions(user)
      expect(screen.queryByText(/groter veld leuker/)).not.toBeInTheDocument()
      await user.selectOptions(screen.getByLabelText('Aantal spelers'), '3')
      expect(screen.getByText('Met meer dan twee spelers is een groter veld leuker.')).toBeVisible()
      await user.click(screen.getByRole('button', { name: /Groter/ }))
      expect(screen.queryByText(/groter veld leuker/)).not.toBeInTheDocument()
    })

    it('makes a room on a field of your own', async () => {
      const api = fakeApi()
      const user = userEvent.setup()
      render(<StartScreen api={api} />)
      await openOptions(user)
      await user.click(screen.getByRole('button', { name: /Eigen veld/ }))
      await user.selectOptions(screen.getByLabelText('Breedte'), '11')
      await user.selectOptions(screen.getByLabelText('Hoogte'), '9')
      await user.click(screen.getByRole('button', { name: 'Nieuwe kamer' }))
      expect(api.createRoom).toHaveBeenCalledWith({
        width: 11,
        height: 9,
        winLength: 5,
        players: 2,
      })
    })

    it('says so when it does not work, and stays on the start screen', async () => {
      const api = fakeApi({ createRoom: vi.fn(() => Promise.reject(new Error('down'))) })
      const user = userEvent.setup()
      render(<StartScreen api={api} />)
      await user.click(screen.getByRole('button', { name: 'Nieuwe kamer' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Het maken van een kamer lukt nu niet',
      )
      expect(window.location.pathname).toBe('/')
      expect(screen.getByRole('button', { name: 'Nieuwe kamer' })).toBeEnabled()
    })
  })

  describe('a house', () => {
    it('makes a house and goes to it', async () => {
      const houseApi = fakeHouseApi()
      const user = userEvent.setup()
      render(<StartScreen api={fakeApi()} houseApi={houseApi} />)
      const card = within(screen.getByRole('region', { name: 'Een huis voor de familie' }))
      await user.click(card.getByRole('button', { name: 'Maak een huis' }))
      await vi.waitFor(() => {
        expect(window.location.pathname).toBe('/huis/123456')
      })
    })

    it('says so when a house cannot be made', async () => {
      const houseApi = fakeHouseApi({ createHouse: vi.fn(() => Promise.reject(new Error('down'))) })
      const user = userEvent.setup()
      render(<StartScreen api={fakeApi()} houseApi={houseApi} />)
      await user.click(screen.getByRole('button', { name: 'Maak een huis' }))
      const card = within(screen.getByRole('region', { name: 'Een huis voor de familie' }))
      expect(await card.findByRole('alert')).toHaveTextContent(
        'Het maken van een huis lukt nu niet',
      )
      expect(window.location.pathname).toBe('/')
    })

    it('offers the way back to the house this browser was in, while it exists', async () => {
      setLastHouse('123456')
      render(<StartScreen api={fakeApi()} houseApi={fakeHouseApi()} />)
      const card = await screen.findByRole('region', { name: 'Je was in een huis' })
      expect(within(card).getByRole('link', { name: 'Terug naar huis 123456' })).toHaveAttribute(
        'href',
        '/huis/123456',
      )
    })

    it('forgets a house that is gone', async () => {
      setLastHouse('123456')
      const houseApi = fakeHouseApi({ houseExists: vi.fn(() => Promise.resolve(false)) })
      render(<StartScreen api={fakeApi()} houseApi={houseApi} />)
      await vi.waitFor(() => {
        expect(getLastHouse()).toBeNull()
      })
      expect(screen.queryByRole('region', { name: 'Je was in een huis' })).not.toBeInTheDocument()
    })

    it('says so when the address of a house was no code', () => {
      render(<StartScreen notice="bad-house-code" api={fakeApi()} houseApi={fakeHouseApi()} />)
      expect(
        within(screen.getByRole('region', { name: 'Meedoen met een code' })).getByRole('alert'),
      ).toHaveTextContent('Dat is geen geldige code voor een huis')
    })
  })

  describe('joining with a code', () => {
    it('makes capitals of what is typed and leaves out what is no letter of a code', async () => {
      const user = userEvent.setup()
      render(<StartScreen api={fakeApi()} />)
      const field = screen.getByLabelText('Code van de kamer of het huis')
      await user.type(field, 'bc-a d')
      expect(field).toHaveValue('BCD')
      await user.type(field, 'fghj')
      expect(field).toHaveValue('BCDF')
    })

    it('says what a code looks like when it is too short, without asking the server', async () => {
      const api = fakeApi()
      const houseApi = fakeHouseApi()
      const user = userEvent.setup()
      render(<StartScreen api={api} houseApi={houseApi} />)
      const field = screen.getByLabelText('Code van de kamer of het huis')
      for (const code of ['bcd', '12345']) {
        await user.clear(field)
        await user.type(field, code)
        await user.click(screen.getByRole('button', { name: 'Meedoen' }))
        expect(screen.getByRole('alert')).toHaveTextContent(
          'Een kamer heeft een code van vier letters zonder klinkers, een huis een code van zes cijfers.',
        )
      }
      expect(api.roomExists).not.toHaveBeenCalled()
      expect(houseApi.houseExists).not.toHaveBeenCalled()
    })

    it('keeps only digits, six at most, once a digit is typed: the code of a house', async () => {
      const user = userEvent.setup()
      render(<StartScreen api={fakeApi()} houseApi={fakeHouseApi()} />)
      const field = screen.getByLabelText('Code van de kamer of het huis')
      await user.type(field, '12 34-5678')
      expect(field).toHaveValue('123456')
    })

    it('goes to the house when the code is a house that exists', async () => {
      const houseApi = fakeHouseApi()
      const user = userEvent.setup()
      render(<StartScreen api={fakeApi()} houseApi={houseApi} />)
      await user.type(screen.getByLabelText('Code van de kamer of het huis'), '012345{Enter}')
      await vi.waitFor(() => {
        expect(window.location.pathname).toBe('/huis/012345')
      })
      expect(houseApi.houseExists).toHaveBeenCalledWith('012345')
    })

    it('says so when there is no such house', async () => {
      const houseApi = fakeHouseApi({ houseExists: vi.fn(() => Promise.resolve(false)) })
      const user = userEvent.setup()
      render(<StartScreen api={fakeApi()} houseApi={houseApi} />)
      await user.type(screen.getByLabelText('Code van de kamer of het huis'), '123456{Enter}')
      expect(await screen.findByRole('alert')).toHaveTextContent('Dat huis bestaat niet')
      expect(window.location.pathname).toBe('/')
    })

    it('says so when there is no such room', async () => {
      const api = fakeApi({ roomExists: vi.fn(() => Promise.resolve(false)) })
      const user = userEvent.setup()
      render(<StartScreen api={api} />)
      await user.type(screen.getByLabelText('Code van de kamer of het huis'), 'bcdf')
      await user.click(screen.getByRole('button', { name: 'Meedoen' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('Die kamer bestaat niet')
      expect(window.location.pathname).toBe('/')
    })

    it('goes to the room when it exists, also on Enter', async () => {
      const api = fakeApi()
      const user = userEvent.setup()
      render(<StartScreen api={api} />)
      await user.type(screen.getByLabelText('Code van de kamer of het huis'), 'bcdf{Enter}')

      await vi.waitFor(() => {
        expect(window.location.pathname).toBe('/kamer/BCDF')
      })
      expect(api.roomExists).toHaveBeenCalledWith('BCDF')
    })

    it('says so when the server cannot be reached', async () => {
      const api = fakeApi({ roomExists: vi.fn(() => Promise.reject(new Error('down'))) })
      const user = userEvent.setup()
      render(<StartScreen api={api} />)
      await user.type(screen.getByLabelText('Code van de kamer of het huis'), 'bcdf')
      await user.click(screen.getByRole('button', { name: 'Meedoen' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Het zoeken naar de kamer lukt nu niet',
      )
    })
  })
})

describe.each([
  {
    language: 'en',
    heading: 'Start a new room',
    create: 'New room',
    join: 'Join',
    local: 'Together on one screen',
    info: 'How does the game work?',
    code: 'That is not a valid code. Ask the person who made the room for the code again.',
    resume: 'Back to room BCDF',
    house: 'Make a house',
    kinds: 'A room has a code of four letters without vowels, a house a code of six digits.',
    count: 'Number of players',
    limit: 'This field takes at most 3 players.',
    world: 'World',
    maps: 'Map',
    asia: 'Asia 48 countries',
    summary: /^World · Asia · 2 players · 7 × 7, five in a row · Change/,
    eurasia: 'Eurasia 93 countries',
    eurasiaSummary: /^World · Eurasia · 2 players/,
  },
  {
    language: 'fy',
    heading: 'In nije keamer starte',
    create: 'Nije keamer',
    join: 'Meidwaan',
    local: 'Tegearre op ien skerm',
    info: 'Hoe wurket it spul?',
    code: 'Dat is gjin jildige koade. Freegje de koade opnij oan wa’t de keamer makke hat.',
    resume: 'Werom nei keamer BCDF',
    house: 'Meitsje in hûs',
    kinds:
      'In keamer hat in koade fan fjouwer letters sûnder klinkers, in hûs in koade fan seis sifers.',
    count: 'Oantal spilers',
    limit: 'Op dit fjild kinne op syn meast 3 spilers.',
    world: 'Wrâld',
    maps: 'Kaart',
    asia: 'Aazje 48 lannen',
    summary: /^Wrâld · Aazje · 2 spilers · 7 × 7, fiif op in rige · Oanpasse/,
    eurasia: 'Euraazje 93 lannen',
    eurasiaSummary: /^Wrâld · Euraazje · 2 spilers/,
  },
] as const)(
  'the start screen in $language',
  ({
    language,
    heading,
    create,
    join,
    local,
    info,
    code,
    resume,
    house,
    kinds,
    count,
    limit,
    world,
    maps,
    asia,
    summary,
    eurasia,
    eurasiaSummary,
  }) => {
    it('says everything in the language, also what went wrong and the way back to a room', async () => {
      setLanguage(language)
      setLastRoom('BCDF')
      render(<StartScreen notice="bad-code" api={fakeApi()} />)
      expect(await screen.findByRole('link', { name: resume })).toBeVisible()
      expect(screen.getByRole('heading', { name: heading })).toBeVisible()
      expect(screen.getByRole('button', { name: create })).toBeVisible()
      expect(screen.getByRole('button', { name: house })).toBeVisible()
      expect(screen.getByRole('button', { name: join })).toBeVisible()
      expect(screen.getByRole('link', { name: local })).toBeVisible()
      expect(screen.getByRole('link', { name: info })).toHaveAttribute('href', '/info')
      expect(screen.getByRole('alert')).toHaveTextContent(code)
      expect(dutchLeaks(language)).toEqual([])
    })

    it('says how many players the field takes, in the language', async () => {
      setLanguage(language)
      render(<StartScreen api={fakeApi()} />)
      await openOptions(userEvent.setup())
      expect(screen.getByLabelText(count)).toHaveAccessibleDescription(limit)
      expect(dutchLeaks(language)).toEqual([])
    })

    it('chooses the map of a world, and says it, in the language (#182)', async () => {
      setLanguage(language)
      const user = userEvent.setup()
      render(<StartScreen api={fakeApi()} loadMap={load} />)
      await openOptions(user)
      await user.click(screen.getByRole('button', { name: world }))
      await user.click(
        within(screen.getByRole('group', { name: maps })).getByRole('button', { name: asia }),
      )
      expect(screen.getByRole('button', { name: summary })).toBeVisible()
      await user.click(
        within(screen.getByRole('group', { name: maps })).getByRole('button', { name: eurasia }),
      )
      expect(screen.getByRole('button', { name: eurasiaSummary })).toBeVisible()
      expect(dutchLeaks(language)).toEqual([])
    })

    it('says why a code is no good, in the language', async () => {
      setLanguage(language)
      render(<StartScreen api={fakeApi()} />)
      await userEvent.setup().click(screen.getByRole('button', { name: join }))
      expect(screen.getByRole('alert')).toHaveTextContent(kinds)
      expect(dutchLeaks(language)).toEqual([])
    })
  },
)
