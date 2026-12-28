import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MapId } from '../../shared/world/maps.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import { getLastWorld, getToken, setBotMode, setLastWorld } from '../online/identity.ts'
import { ComputerGame } from '../play/ComputerGame.tsx'
import { realGeometry } from './testMap.ts'
import { fakeWorld, WORLD_ID, worldWith } from './testApi.ts'
import type { FakeWorld } from './testApi.ts'

const load = vi.fn((id: MapId) => Promise.resolve(realGeometry(id)))

const button = (name: string | RegExp) => screen.getByRole('button', { name })

/** "Tegen een bot" with Wereld chosen, on this server. */
function shown(fake: FakeWorld = fakeWorld()) {
  setBotMode('world')
  const user = userEvent.setup()
  render(<ComputerGame world={{ api: fake.api, load }} />)
  return { user, fake }
}

const land = (code: string) => {
  const found = document.querySelector(`path.world-land[data-code="${code}"]`)
  if (!found) throw new Error(`no land for ${code}`)
  return found
}

/** Chooses the country you begin in, on the map. */
async function choose(user: ReturnType<typeof userEvent.setup>, code: string, name: string) {
  await user.click(button('Kies op de kaart'))
  await waitFor(() => {
    expect(document.querySelector('svg.world-map')).not.toBeNull()
  })
  await user.click(land(code))
  await user.click(button(`Begin in ${name}`))
}

beforeEach(() => {
  setLanguage('nl')
})

afterEach(() => {
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
  setLanguage('nl')
})

describe('the choice between one game and a world', () => {
  it('is one game until a world is chosen, and the choice is remembered', async () => {
    const user = userEvent.setup()
    const first = render(<ComputerGame />)
    expect(button('Eén spel')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('heading', { name: 'Nieuwe wereld' })).toBeNull()
    expect(screen.getByRole('group', { name: 'Wie speelt er mee?' })).toBeVisible()

    await user.click(button('Wereld'))
    expect(button('Wereld')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', { name: 'Nieuwe wereld' })).toBeVisible()
    expect(screen.queryByRole('group', { name: 'Wie speelt er mee?' })).toBeNull()
    first.unmount()

    render(<ComputerGame />)
    expect(button('Wereld')).toHaveAttribute('aria-pressed', 'true')
    await user.click(button('Eén spel'))
    expect(screen.getByRole('group', { name: 'Wie speelt er mee?' })).toBeVisible()
  })
})

describe('a new world', () => {
  it('has your country, the field, your shape, how it works and Start de wereld', () => {
    shown()
    const section = within(screen.getByRole('region', { name: 'Nieuwe wereld' }))
    expect(section.getByText('Je land')).toBeVisible()
    expect(section.getByText('Nog geen land gekozen')).toBeVisible()
    expect(section.getByRole('group', { name: 'Kies je vorm' })).toBeVisible()
    expect(
      within(screen.getByRole('region', { name: 'Zo werkt het' })).getByText(
        /alle 47 landen van jou/,
      ),
    ).toBeVisible()
    expect(section.getByRole('button', { name: 'Start de wereld' })).toBeEnabled()
  })

  it('offers only fields of more than 36 cells, 7 × 7 with five in a row first', async () => {
    const { user } = shown()
    expect(screen.queryByRole('button', { name: /^Klassiek/ })).toBeNull()
    expect(button(/^Groter/)).toHaveAttribute('aria-pressed', 'true')
    // A field of your own can't be made smaller than that either.
    await user.click(button(/^Eigen veld/))
    const width = screen.getByRole('combobox', { name: 'Breedte' })
    expect(within(width).getByRole('option', { name: '3' })).toBeDisabled()
    expect(within(width).getByRole('option', { name: '9' })).toBeEnabled()
  })

  it('chooses your country on the map, and says which one with its level', async () => {
    const { user } = shown()
    await choose(user, 'NLD', 'Nederland')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Nederland · Gemiddelde start')).toBeVisible()
  })

  it('puts the focus on the way to choose a country when there is none yet', async () => {
    const { user, fake } = shown()
    await user.click(button('Start de wereld'))
    expect(button('Kies op de kaart')).toHaveFocus()
    expect(fake.calls).not.toContain('createWorld')
  })

  it('makes the world with the country, the field and the shape, and goes to its address', async () => {
    const { user, fake } = shown()
    await choose(user, 'NLD', 'Nederland')
    await user.click(button('Start de wereld'))
    await waitFor(() => {
      expect(window.location.pathname).toBe(`/wereld/${WORLD_ID}`)
    })
    expect(fake.calls).toEqual(['createWorld'])
    expect(fake.world().players[0]).toMatchObject({ country: 'NLD', shape: 'cross', lives: 3 })
    expect(fake.world().field).toEqual({ width: 7, height: 7, winLength: 5 })
    expect(getLastWorld()).toBe(WORLD_ID)
  })

  it('makes an easier world only when "Makkelijkere wereld" is ticked, unticked at first', async () => {
    const { user, fake } = shown()
    const box = screen.getByRole('checkbox', { name: 'Makkelijkere wereld' })
    expect(box).not.toBeChecked()
    expect(box).toHaveAccessibleDescription('De Moeilijke landen spelen als Gemiddelde landen.')
    await user.click(box)
    expect(box).toBeChecked()
    await choose(user, 'NLD', 'Nederland')
    await user.click(button('Start de wereld'))
    await waitFor(() => {
      expect(fake.calls).toEqual(['createWorld'])
    })
    expect(fake.world().easier).toBe(true)
  })

  it('makes an ordinary world without the tick', async () => {
    const { user, fake } = shown()
    await choose(user, 'NLD', 'Nederland')
    await user.click(button('Start de wereld'))
    await waitFor(() => {
      expect(fake.calls).toEqual(['createWorld'])
    })
    expect(fake.world().easier).toBeUndefined()
  })

  it.each([
    ['en', 'Easier world', 'The Hard countries play as Medium ones.'],
    ['fy', 'Makliker wrâld', 'De Dreeche lannen spylje as Gemiddelde lannen.'],
  ] as const)('offers the tick in %s', (language, label, hint) => {
    setLanguage(language)
    shown()
    expect(screen.getByRole('checkbox', { name: label })).toHaveAccessibleDescription(hint)
    expect(dutchLeaks(language)).toEqual([])
  })

  it('plays with the shape you picked', async () => {
    const { user, fake } = shown()
    await choose(user, 'NLD', 'Nederland')
    await user.click(
      within(screen.getByRole('group', { name: 'Kies je vorm' })).getByRole('button', {
        name: 'cirkel',
      }),
    )
    await user.click(button('Start de wereld'))
    await waitFor(() => {
      expect(fake.calls).toContain('createWorld')
    })
    expect(fake.world().players[0]?.shape).toBe('circle')
  })

  it('says when the world could not be made, and stays', async () => {
    const { user, fake } = shown()
    fake.failNext('createWorld', 'network')
    await choose(user, 'NLD', 'Nederland')
    await user.click(button('Start de wereld'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'De wereld kon niet gemaakt worden. Probeer het nog eens.',
    )
    expect(window.location.pathname).toBe('/')
    expect(button('Start de wereld')).toBeEnabled()
  })
})

describe('the map of a new world', () => {
  const tile = (name: RegExp) =>
    within(screen.getByRole('group', { name: 'Kaart' })).getByRole('button', { name })

  it('starts with three tiles, Europa chosen, each with its name and number of countries', () => {
    shown()
    const group = within(screen.getByRole('group', { name: 'Kaart' }))
    const tiles = group.getAllByRole('button')
    expect(tiles.map((each) => each.textContent)).toEqual([
      'Europa 47 landen',
      'Azië 48 landen',
      'Eurazië 93 landen',
    ])
    expect(tile(/^Europa/)).toHaveAttribute('aria-pressed', 'true')
    expect(tile(/^Azië/)).toHaveAttribute('aria-pressed', 'false')
    expect(tile(/^Eurazië/)).toHaveAttribute('aria-pressed', 'false')
    // The picture is decoration: the words say which map it is.
    for (const each of tiles) {
      expect(each.querySelector('.map-tile-picture')).toHaveAttribute('aria-hidden', 'true')
    }
  })

  it('is chosen with the keyboard, and says the chosen map’s number in Zo werkt het', async () => {
    const { user } = shown()
    // Tab reaches both tiles, Europa first, and Space chooses one.
    for (let step = 0; step < 10 && document.activeElement !== tile(/^Europa/); step++) {
      await user.tab()
    }
    expect(tile(/^Europa/)).toHaveFocus()
    await user.tab()
    expect(tile(/^Azië/)).toHaveFocus()
    await user.keyboard(' ')
    expect(tile(/^Azië/)).toHaveAttribute('aria-pressed', 'true')
    expect(tile(/^Europa/)).toHaveAttribute('aria-pressed', 'false')
    expect(
      within(screen.getByRole('region', { name: 'Zo werkt het' })).getByText(
        /alle 48 landen van jou/,
      ),
    ).toBeVisible()
  })

  it('chooses a country of Asia on its map and makes the world on Asia', async () => {
    const { user, fake } = shown()
    await user.click(tile(/^Azië/))
    await user.click(button('Kies op de kaart'))
    expect(await screen.findByRole('dialog', { name: 'Kies je land' })).toHaveTextContent(
      'Azië · 48 landen',
    )
    await waitFor(() => {
      expect(document.querySelector('svg.world-map')).not.toBeNull()
    })
    await user.click(land('JPN'))
    await user.click(button('Begin in Japan'))
    expect(screen.getByText('Japan · Gemiddelde start')).toBeVisible()
    await user.click(button('Start de wereld'))
    await waitFor(() => {
      expect(window.location.pathname).toBe(`/wereld/${WORLD_ID}`)
    })
    expect(fake.world().players[0]).toMatchObject({ country: 'JPN' })
    // The world is Asia's: its countries are the 48 of Asia.
    expect(Object.keys(fake.world().owners)).toHaveLength(48)
    expect(fake.world().owners).toHaveProperty('TWN')
  })

  it('plays a world on Eurasia, keeping the country you chose when it is on that map too', async () => {
    const { user, fake } = shown()
    await choose(user, 'NLD', 'Nederland')
    await user.click(tile(/^Eurazië/))
    // The start difficulty is computed from this map, so it may differ from Europe's.
    expect(screen.getByText(/^Nederland · \w+ start$/)).toBeVisible()
    await user.click(button('Start de wereld'))
    await waitFor(() => {
      expect(fake.calls).toContain('createWorld')
    })
    expect(fake.world().players[0]).toMatchObject({ country: 'NLD' })
    expect(Object.keys(fake.world().owners)).toHaveLength(93)
  })

  it('forgets your country when it is not on the other map', async () => {
    const { user } = shown()
    await choose(user, 'NLD', 'Nederland')
    await user.click(tile(/^Azië/))
    expect(screen.getByText('Nog geen land gekozen')).toBeVisible()
    await user.click(tile(/^Europa/))
    expect(screen.getByText('Nog geen land gekozen')).toBeVisible()
  })

  it('keeps Turkey, which is on both maps', async () => {
    const { user, fake } = shown()
    await choose(user, 'TUR', 'Turkije')
    await user.click(tile(/^Azië/))
    expect(screen.getByText('Turkije · Makkelijke start')).toBeVisible()
    await user.click(button('Start de wereld'))
    await waitFor(() => {
      expect(fake.calls).toContain('createWorld')
    })
    expect(fake.world().players[0]).toMatchObject({ country: 'TUR' })
    expect(Object.keys(fake.world().owners)).toHaveLength(48)
  })

  it('loads the drawing of each map for its tile', async () => {
    load.mockClear()
    shown()
    await waitFor(() => {
      expect(document.querySelectorAll('.map-tile svg.world-mini')).toHaveLength(3)
    })
    expect(load.mock.calls.map(([id]) => id).sort()).toEqual(['asia', 'eurasia', 'europe'])
  })
})

describe('the world that is going', () => {
  it('is not there when this browser has none', () => {
    shown()
    expect(screen.queryByRole('heading', { name: 'Je wereld' })).toBeNull()
  })

  it('is offered with its countries and lives, and goes on at its address', async () => {
    const fake = fakeWorld({ world: worldWith(['NLD', 'BEL'], { lives: 2 }), token: getToken() })
    setLastWorld(WORLD_ID)
    const { user } = shown(fake)
    const card = within(await screen.findByRole('region', { name: 'Je wereld' }))
    expect(card.getByText('Europa · vanuit Nederland')).toBeVisible()
    expect(card.getByText('2 van 47 landen')).toBeVisible()
    expect(card.getByRole('img', { name: '2 van 3 levens over' })).toBeVisible()
    await user.click(card.getByRole('button', { name: 'Verder spelen' }))
    expect(window.location.pathname).toBe(`/wereld/${WORLD_ID}`)
  })

  it('is not offered when it is somebody else’s', async () => {
    const fake = fakeWorld({ world: worldWith(['NLD']), token: 'the-token-of-another-browser' })
    setLastWorld(WORLD_ID)
    shown(fake)
    await waitFor(() => {
      expect(fake.calls).toContain('getWorld')
    })
    expect(screen.queryByRole('heading', { name: 'Je wereld' })).toBeNull()
  })

  it('is forgotten when the world is gone', async () => {
    setLastWorld('another-world-0001')
    shown()
    await waitFor(() => {
      expect(getLastWorld()).toBeNull()
    })
    expect(screen.queryByRole('heading', { name: 'Je wereld' })).toBeNull()
  })

  it('is not offered when it has ended', async () => {
    const world = { ...worldWith(['NLD', 'BEL']), endedAt: Date.UTC(2026, 11, 2), winner: null }
    const fake = fakeWorld({ world, token: getToken() })
    setLastWorld(WORLD_ID)
    shown(fake)
    await waitFor(() => {
      expect(fake.calls).toContain('getWorld')
    })
    expect(screen.queryByRole('heading', { name: 'Je wereld' })).toBeNull()
  })
})

describe.each([
  {
    id: 'en',
    one: 'One game',
    world: 'World',
    fresh: 'New world',
    pick: 'Choose on the map',
    begin: 'Begin in Netherlands',
    start: 'Start the world',
    yours: 'Your world',
    keep: 'Keep playing',
    maps: 'Map',
    asia: 'Asia 48 countries',
    japan: 'Begin in Japan',
    from: 'Europe · from Netherlands',
    europe: 'Europe 47 countries',
    none: 'No country chosen yet',
    turkey: 'Begin in Turkey',
    turkeyStart: 'Turkey · Easy start',
  },
  {
    id: 'fy',
    one: 'Ien spul',
    world: 'Wrâld',
    fresh: 'Nije wrâld',
    pick: 'Kies op de kaart',
    begin: 'Begjin yn Nederlân',
    start: 'Start de wrâld',
    yours: 'Dyn wrâld',
    keep: 'Fierder spylje',
    maps: 'Kaart',
    asia: 'Aazje 48 lannen',
    japan: 'Begjin yn Japan',
    from: 'Europa · begûn yn Nederlân',
    europe: 'Europa 47 lannen',
    none: 'Noch gjin lân keazen',
    turkey: 'Begjin yn Turkije',
    turkeyStart: 'Turkije · Maklike start',
  },
] as const)(
  'the choice of a world in $id',
  ({
    id,
    one,
    world,
    fresh,
    pick,
    begin,
    start,
    yours,
    keep,
    maps,
    asia,
    japan,
    from,
    europe,
    none,
    turkey,
    turkeyStart,
  }) => {
    it('has no Dutch on it, with a country chosen', async () => {
      setLanguage(id)
      const fake = fakeWorld({ world: worldWith(['NLD']), token: getToken() })
      setLastWorld(WORLD_ID)
      const { user } = shown(fake)
      expect(screen.getByRole('button', { name: one })).toBeVisible()
      expect(await screen.findByRole('heading', { name: yours })).toBeVisible()
      expect(screen.getByRole('button', { name: keep })).toBeVisible()
      expect(screen.getByRole('heading', { name: fresh })).toBeVisible()
      expect(dutchLeaks(id)).toEqual([])
      await user.click(screen.getByRole('button', { name: pick }))
      await waitFor(() => {
        expect(document.querySelector('svg.world-map')).not.toBeNull()
      })
      expect(dutchLeaks(id)).toEqual([])
      await user.click(land('NLD'))
      await user.click(screen.getByRole('button', { name: begin }))
      expect(screen.getByRole('button', { name: start })).toBeVisible()
      expect(screen.getByRole('button', { name: world })).toBeVisible()
      expect(screen.getByText(from)).toBeVisible()
      expect(dutchLeaks(id)).toEqual([])
    })

    it('has no Dutch on it with Asia and a country of Asia chosen', async () => {
      setLanguage(id)
      const { user, fake } = shown()
      const tiles = within(screen.getByRole('group', { name: maps }))
      await user.click(tiles.getByRole('button', { name: asia }))
      expect(tiles.getByRole('button', { name: asia })).toHaveAttribute('aria-pressed', 'true')
      await user.click(screen.getByRole('button', { name: pick }))
      await waitFor(() => {
        expect(document.querySelector('svg.world-map')).not.toBeNull()
      })
      expect(dutchLeaks(id)).toEqual([])
      await user.click(land('JPN'))
      await user.click(screen.getByRole('button', { name: japan }))
      expect(dutchLeaks(id)).toEqual([])
      await user.click(screen.getByRole('button', { name: start }))
      await waitFor(() => {
        expect(fake.calls).toContain('createWorld')
      })
      expect(fake.world().players[0]).toMatchObject({ country: 'JPN' })
    })

    it('forgets the Netherlands on Asia, keeps Turkey, and has no Dutch on it', async () => {
      setLanguage(id)
      const { user } = shown()
      const tiles = within(screen.getByRole('group', { name: maps }))
      const pickOn = async (code: string, name: string) => {
        await user.click(screen.getByRole('button', { name: pick }))
        await waitFor(() => {
          expect(document.querySelector('svg.world-map')).not.toBeNull()
        })
        await user.click(land(code))
        await user.click(screen.getByRole('button', { name }))
      }
      await pickOn('NLD', begin)
      await user.click(tiles.getByRole('button', { name: asia }))
      expect(screen.getByText(none)).toBeVisible()
      await user.click(tiles.getByRole('button', { name: europe }))
      await pickOn('TUR', turkey)
      await user.click(tiles.getByRole('button', { name: asia }))
      // Chosen on Europe, where it is a medium start; on Asia it is an easy one.
      expect(screen.getByText(turkeyStart)).toBeVisible()
      expect(dutchLeaks(id)).toEqual([])
    })
  },
)
