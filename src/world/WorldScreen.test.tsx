import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EUROPE } from '../../shared/world/europe.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import { WorldScreen } from './WorldScreen.tsx'
import type { WorldScreenProps } from './WorldScreen.tsx'
import { ME, sampleWorld } from './sample.ts'
import { realGeometry } from './testMap.ts'

const load = () => Promise.resolve(realGeometry())

function playing(extra: Partial<Extract<WorldScreenProps, { mode: 'play' }>> = {}) {
  return {
    mode: 'play',
    world: sampleWorld(['BEL']),
    me: ME,
    load,
    onClose: vi.fn(),
    onAttack: vi.fn(),
    ...extra,
  } satisfies WorldScreenProps
}

function choosing(extra: Partial<Extract<WorldScreenProps, { mode: 'choose' }>> = {}) {
  return {
    mode: 'choose',
    shape: 'cross',
    load,
    onClose: vi.fn(),
    onChoose: vi.fn(),
    ...extra,
  } satisfies WorldScreenProps
}

/** The map, once it is drawn. */
const theMap = () => document.querySelector('svg.world-map')

/** The width of what the map shows, in map units. */
const viewBoxWidth = () => Number(theMap()?.getAttribute('viewBox')?.split(' ')[2])

/** Waits for the map to be drawn. */
const mapDrawn = () =>
  waitFor(() => {
    expect(theMap()).not.toBeNull()
  })

/** Renders the screen and waits for the map. */
async function shown(props: WorldScreenProps) {
  const user = userEvent.setup()
  const view = render(<WorldScreen {...props} />)
  await mapDrawn()
  return { user, ...view }
}

/** The path of a country in the map: the land of it, as a tap on the map finds it. */
function land(code: string): Element {
  const found = document.querySelector(`path.world-land[data-code="${code}"]`)
  if (!found) throw new Error(`no land for ${code}`)
  return found
}

const card = () => screen.getByRole('region', { name: /Gekozen land|Chosen country|Keazen lân/ })

describe('the world screen in Dutch', () => {
  it('shows the bar: what you have, your lives and Lijst', async () => {
    await shown(playing({ world: sampleWorld(['BEL'], 1) }))
    expect(screen.getByRole('heading', { name: 'Europa' })).toBeInTheDocument()
    expect(screen.getByText('2 van 47 landen')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '2 van 3 levens over' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lijst' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Inzoomen' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Uitzoomen' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Naar jouw landen' })).toBeEnabled()
  })

  it('names the map with what is yours and what you can attack', async () => {
    await shown(playing())
    expect(
      screen.getByRole('img', {
        name: 'De kaart van Europa en Noord-Afrika. Jij hebt België en Nederland. Je kunt Denemarken, Luxemburg, Verenigd Koninkrijk, Duitsland en Frankrijk aanvallen.',
      }),
    ).toBeInTheDocument()
  })

  it('is a dialog that makes the rest of the page inert and gives it back', async () => {
    const { unmount } = render(
      <div>
        <p data-testid="page">De pagina</p>
      </div>,
    )
    const view = render(<WorldScreen {...playing()} />)
    await mapDrawn()
    expect(screen.getByRole('dialog', { name: 'Europa' })).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByTestId('page').parentElement?.parentElement).toHaveAttribute('inert')
    expect(document.documentElement).toHaveAttribute('data-world')
    view.unmount()
    expect(document.documentElement).not.toHaveAttribute('data-world')
    expect(screen.getByTestId('page').parentElement?.parentElement).not.toHaveAttribute('inert')
    unmount()
  })

  it('has a card for a country you can attack, and attacks it', async () => {
    const props = playing()
    const { user } = await shown(props)
    await user.click(land('FRA'))
    const chosen = within(card())
    expect(chosen.getByRole('heading', { name: 'Frankrijk' })).toBeInTheDocument()
    expect(
      chosen.getByText('Moeilijk · Wildebras: dreigt en zit je op de huid'),
    ).toBeInTheDocument()
    expect(chosen.getByText('Grenst aan België · 7 × 7, vijf op een rij')).toBeInTheDocument()
    await user.click(chosen.getByRole('button', { name: 'Val Frankrijk aan' }))
    expect(props.onAttack).toHaveBeenCalledExactlyOnceWith('FRA')
  })

  it('counts a tap on the sea of a country too', async () => {
    const { user } = await shown(playing())
    const sea = document.querySelector('path.world-sea[data-code="FRA"]')
    expect(sea).not.toBeNull()
    if (sea) await user.click(sea)
    expect(within(card()).getByRole('heading', { name: 'Frankrijk' })).toBeInTheDocument()
  })

  it('names which of your countries a country borders', async () => {
    const { user } = await shown(playing())
    await user.click(land('DEU'))
    expect(
      within(card()).getByText('Grenst aan België en Nederland · 7 × 7, vijf op een rij'),
    ).toBeInTheDocument()
  })

  it('has a card without a button for a country you don’t border, and says what to conquer first', async () => {
    const { user } = await shown(playing())
    await user.click(land('POL'))
    const chosen = within(card())
    expect(chosen.getByRole('heading', { name: 'Polen' })).toBeInTheDocument()
    expect(
      chosen.getByText('Je grenst nog niet aan Polen. Verover eerst Denemarken.'),
    ).toBeInTheDocument()
    expect(chosen.queryByRole('button', { name: /aan$/ })).toBeNull()
  })

  it('says only the first sentence when there is nothing to conquer first', async () => {
    const { user } = await shown(playing())
    await user.click(land('LBY'))
    expect(within(card()).getByText('Je grenst nog niet aan Libië.')).toBeInTheDocument()
  })

  it('has a card for your own country', async () => {
    const { user } = await shown(playing())
    await user.click(land('NLD'))
    const chosen = within(card())
    expect(chosen.getByRole('heading', { name: 'Nederland' })).toBeInTheDocument()
    expect(chosen.getByText('Van jou')).toBeInTheDocument()
    expect(chosen.queryByRole('button', { name: /aan$/ })).toBeNull()
  })

  it('can’t choose the land outside the world, and a tap on it puts the card away', async () => {
    const { user } = await shown(playing())
    await user.click(land('FRA'))
    expect(screen.queryByRole('region', { name: 'Gekozen land' })).not.toBeNull()
    const outside = document.querySelector('path.world-land[data-outside]')
    expect(outside).not.toBeNull()
    if (outside) await user.click(outside)
    expect(screen.queryByRole('region', { name: 'Gekozen land' })).toBeNull()
  })

  it('puts the card away with its cross', async () => {
    const { user } = await shown(playing())
    await user.click(land('FRA'))
    await user.click(screen.getByRole('button', { name: 'Sluit het kaartje' }))
    expect(screen.queryByRole('region', { name: 'Gekozen land' })).toBeNull()
  })

  it('goes through the countries you can attack with the tab key, easiest first, and chooses with Enter', async () => {
    const props = playing()
    const { user } = await shown(props)
    const targets = [...document.querySelectorAll('path.world-target')].map((path) =>
      path.getAttribute('data-code'),
    )
    expect(targets).toEqual(['DNK', 'LUX', 'GBR', 'DEU', 'FRA'])

    const france = screen.getByRole('button', { name: 'Frankrijk, Moeilijk' })
    france.focus()
    await user.keyboard('{Enter}')
    const chosen = within(card())
    expect(chosen.getByRole('heading', { name: 'Frankrijk' })).toBeInTheDocument()
    // The focus goes to the button, so that Enter attacks.
    await waitFor(() => {
      expect(chosen.getByRole('button', { name: 'Val Frankrijk aan' })).toHaveFocus()
    })
    await user.keyboard('{Enter}')
    expect(props.onAttack).toHaveBeenCalledWith('FRA')
  })

  it('closes with the cross, and with Escape after the card is put away', async () => {
    const props = playing()
    const { user } = await shown(props)
    await user.click(land('FRA'))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Gekozen land' })).toBeNull()
    expect(props.onClose).not.toHaveBeenCalled()
    await user.keyboard('{Escape}')
    expect(props.onClose).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Sluiten' }))
    expect(props.onClose).toHaveBeenCalledTimes(2)
  })

  it('zooms with the buttons', async () => {
    const { user } = await shown(playing())
    const width = () =>
      Number(document.querySelector('svg.world-map')?.getAttribute('viewBox')?.split(' ')[2])
    const before = width()
    await user.click(screen.getByRole('button', { name: 'Inzoomen' }))
    expect(width()).toBeCloseTo(before / 2, 0)
    await user.click(screen.getByRole('button', { name: 'Uitzoomen' }))
    expect(width()).toBeCloseTo(before, 0)
    await user.click(screen.getByRole('button', { name: 'Inzoomen' }))
    await user.click(screen.getByRole('button', { name: 'Naar jouw landen' }))
    expect(width()).toBeCloseTo(before, 0)
  })

  it('opens zoomed in on your countries', async () => {
    await shown(playing())
    const box = document
      .querySelector('svg.world-map')
      ?.getAttribute('viewBox')
      ?.split(' ')
      .map(Number)
    // The whole map is 6,400 km wide and the screen starts on a few hundred.
    expect(box?.[2]).toBeLessThan(3000)
  })
})

describe('Lijst', () => {
  it('plays no country as Moeilijk in an easier world: not on the map, in the card or in the Lijst', async () => {
    const world = { ...sampleWorld(['BEL']), easier: true as const }
    const { user } = await shown(playing({ world }))
    // France is hard on the map, and medium here.
    expect(screen.getByRole('button', { name: 'Frankrijk, Gemiddeld' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Moeilijk/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Lijst' }))
    const sheet = within(screen.getByRole('dialog', { name: 'Aanvallen' }))
    const key = within(sheet.getByRole('list', { name: 'Kleuren op de kaart' }))
    expect(key.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Van jou',
      'Kun je aanvallen',
      'Makkelijk',
      'Gemiddeld',
    ])
    expect(sheet.queryByText(/Moeilijk/)).toBeNull()
  })

  it('lists what you can attack, easiest first, with the key and what is yours', async () => {
    const props = playing()
    const { user } = await shown(props)
    await user.click(screen.getByRole('button', { name: 'Lijst' }))
    const sheet = within(screen.getByRole('dialog', { name: 'Aanvallen' }))
    expect(sheet.getByText('Je grenst aan 5 landen, de makkelijkste eerst.')).toBeInTheDocument()
    const key = within(sheet.getByRole('list', { name: 'Kleuren op de kaart' }))
    expect(key.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Van jou',
      'Kun je aanvallen',
      'Makkelijk',
      'Gemiddeld',
      'Moeilijk',
    ])
    const rows = sheet
      .getAllByRole('button', { name: /^Val / })
      .map((button) => button.getAttribute('aria-label'))
    expect(rows).toEqual([
      'Val Denemarken aan',
      'Val Luxemburg aan',
      'Val Verenigd Koninkrijk aan',
      'Val Duitsland aan',
      'Val Frankrijk aan',
    ])
    expect(sheet.getByText('Makkelijk · Aanvaller')).toBeInTheDocument()
    expect(sheet.getByRole('heading', { name: 'Van jou' })).toBeInTheDocument()
    expect(sheet.getByText('Nederland')).toBeInTheDocument()

    await user.click(sheet.getByRole('button', { name: 'Val Luxemburg aan' }))
    expect(props.onAttack).toHaveBeenCalledExactlyOnceWith('LUX')
  })

  it('has the map behind it inert, closes with Escape and gives the focus back to its button', async () => {
    const { user } = await shown(playing())
    const button = screen.getByRole('button', { name: 'Lijst' })
    await user.click(button)
    const sheet = screen.getByRole('dialog', { name: 'Aanvallen' })
    expect(sheet).toHaveFocus()
    expect(document.querySelector('.world-main')).toHaveAttribute('inert')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Aanvallen' })).toBeNull()
    expect(document.querySelector('.world-main')).not.toHaveAttribute('inert')
    expect(button).toHaveFocus()
  })

  it('says so when there is nothing to attack', async () => {
    const world = sampleWorld(['BEL'])
    const over = { ...world, endedAt: 5 }
    const { user } = await shown(playing({ world: over }))
    await user.click(screen.getByRole('button', { name: 'Lijst' }))
    expect(screen.getByText('Je kunt nu geen land aanvallen.')).toBeInTheDocument()
    expect(
      screen.getByRole('img', {
        name: 'De kaart van Europa en Noord-Afrika. Jij hebt België en Nederland. Je kunt nu geen land aanvallen.',
      }),
    ).toBeInTheDocument()
  })
})

describe('choosing your country', () => {
  it('has every country choosable, and a card with a button that begins there', async () => {
    const props = choosing()
    const { user } = await shown(props)
    expect(screen.getByRole('heading', { name: 'Kies je land' })).toBeInTheDocument()
    expect(screen.getByText('Europa · 47 landen')).toBeInTheDocument()
    expect(
      screen.getByRole('img', {
        name: 'De kaart van Europa en Noord-Afrika. Kies het land waar je in begint.',
      }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: '2 van 3 levens over' })).toBeNull()
    expect(document.querySelectorAll('path.world-target')).toHaveLength(47)
    await user.click(land('NLD'))
    const chosen = within(card())
    expect(chosen.getByRole('heading', { name: 'Nederland' })).toBeInTheDocument()
    expect(chosen.getByText('Gemiddelde start')).toBeInTheDocument()
    expect(chosen.getByText('4 buurlanden, 2 daarvan makkelijk te verslaan')).toBeInTheDocument()
    // Not how its bot plays: you play your own country yourself.
    expect(chosen.queryByText(/Verdediger|Makkelijk ·/)).toBeNull()
    expect(
      chosen.getByText('Grenst aan België, Denemarken, Duitsland en Verenigd Koninkrijk'),
    ).toBeInTheDocument()
    await user.click(chosen.getByRole('button', { name: 'Begin in Nederland' }))
    expect(props.onChoose).toHaveBeenCalledExactlyOnceWith('NLD')
  })

  it('lists all countries by name, and can’t choose one somebody has taken', async () => {
    const props = choosing({ taken: [{ country: 'DEU', shape: 'circle', name: 'Sanne' }] })
    const { user } = await shown(props)
    expect(document.querySelectorAll('path.world-target')).toHaveLength(36)
    await user.click(screen.getByRole('button', { name: 'Lijst' }))
    const sheet = within(screen.getByRole('dialog', { name: 'Alle landen' }))
    const names = sheet.getAllByRole('button').map((button) => button.getAttribute('aria-label'))
    expect(names.filter((name) => name?.startsWith('Begin in'))).toHaveLength(37)
    expect(names[1]).toBe('Begin in Albanië')
    expect(sheet.getByRole('button', { name: 'Begin in Duitsland' })).toBeDisabled()
    expect(sheet.getByText('Gekozen door Sanne')).toBeInTheDocument()
    // Belgium borders Germany: it can't be chosen, and says why.
    expect(sheet.getByRole('button', { name: /^België, niet te kiezen/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    await user.click(sheet.getByRole('button', { name: 'Begin in Albanië' }))
    expect(props.onChoose).toHaveBeenCalledExactlyOnceWith('ALB')
  })

  it('shows a taken country as somebody else’s, with no button', async () => {
    const { user } = await shown(
      choosing({ taken: [{ country: 'DEU', shape: 'circle', name: 'Sanne' }] }),
    )
    await user.click(land('DEU'))
    const chosen = within(card())
    expect(chosen.getByText('Makkelijke start')).toBeInTheDocument()
    expect(chosen.getByText(/ buurlanden, \d+ daarvan makkelijk te verslaan$/)).toBeInTheDocument()
    expect(chosen.getByText('Gekozen door Sanne')).toBeInTheDocument()
    expect(chosen.queryByRole('button', { name: /^Begin in/ })).toBeNull()
  })
})

describe('when the map or the world is not there', () => {
  it('has the bar and the buttons and says the map is loading', () => {
    render(<WorldScreen {...playing({ load: () => new Promise(() => undefined) })} />)
    expect(screen.getByRole('status')).toHaveTextContent('De kaart wordt geladen…')
    expect(screen.getByRole('heading', { name: 'Europa' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sluiten' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Inzoomen' })).toBeDisabled()
    expect(theMap()).toBeNull()
  })

  it('says the world is loading while only the map is there', async () => {
    render(<WorldScreen {...playing({ world: null })} />)
    expect(await screen.findByRole('status')).toHaveTextContent('De kaart wordt geladen…')
  })

  it('says the world can’t be loaded when the map fails, and tries the map again', async () => {
    const attempts = vi
      .fn<() => ReturnType<typeof load>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockImplementation(load)
    const user = userEvent.setup()
    render(<WorldScreen {...playing({ load: attempts })} />)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('De wereld kon niet geladen worden. Je voortgang is niet weg.')
    await user.click(within(alert).getByRole('button', { name: 'Probeer opnieuw' }))
    await mapDrawn()
    expect(attempts).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says the same when the world can’t be loaded, and asks for it again', async () => {
    const onRetry = vi.fn()
    const user = userEvent.setup()
    render(<WorldScreen {...playing({ world: null, failed: true, onRetry })} />)
    const alert = await screen.findByRole('alert')
    await user.click(within(alert).getByRole('button', { name: 'Probeer opnieuw' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})

describe.each([
  {
    id: 'en',
    heading: 'Europe',
    attack: 'Attack France',
    sheet: 'Attack',
    list: 'List',
    begin: 'Begin in Netherlands',
  },
  {
    id: 'fy',
    heading: 'Europa',
    attack: 'Fal Frankryk oan',
    sheet: 'Oanfalle',
    list: 'Lyst',
    begin: 'Begjin yn Nederlân',
  },
] as const)('the world screen in $id', ({ id, heading, attack, sheet, list, begin }) => {
  it('has no Dutch on it, with a country chosen and with Lijst open', async () => {
    setLanguage(id)
    const props = playing()
    const { user } = await shown(props)
    await user.click(land('FRA'))
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
    expect(within(card()).getByRole('button', { name: attack })).toBeInTheDocument()
    expect(dutchLeaks(id)).toEqual([])
    await user.click(screen.getByRole('button', { name: list }))
    expect(dutchLeaks(id)).toEqual([])
    await user.click(
      within(screen.getByRole('dialog', { name: sheet })).getByRole('button', { name: attack }),
    )
    expect(props.onAttack).toHaveBeenCalledWith('FRA')
  })

  it('names the map in the language', async () => {
    setLanguage(id)
    await shown(playing())
    const name = theMap()?.getAttribute('aria-label') ?? ''
    expect(name).not.toMatch(/Duitsland|Frankrijk|Jij hebt/)
  })

  it('has the texts for choosing, and for when the map fails', async () => {
    setLanguage(id)
    const { user } = await shown(choosing())
    await user.click(land('NLD'))
    expect(within(card()).getByRole('button', { name: begin })).toBeInTheDocument()
    expect(dutchLeaks(id)).toEqual([])
  })

  it('has a loading and a failing state without Dutch', async () => {
    setLanguage(id)
    const { unmount } = render(
      <WorldScreen {...playing({ load: () => new Promise(() => undefined) })} />,
    )
    expect(dutchLeaks(id)).toEqual([])
    unmount()
    render(<WorldScreen {...playing({ load: () => Promise.reject(new Error('no')) })} />)
    await screen.findByRole('alert')
    expect(dutchLeaks(id)).toEqual([])
  })
})

describe.each([
  { id: 'en', name: 'Builder', hint: 'saves up and strikes late' },
  { id: 'fy', name: 'Bouwer', hint: 'sparret op en slacht let ta' },
] as const)('the card of a country that plays as the builder, in $id', ({ id, name, hint }) => {
  it('says so, with what it likes to do', async () => {
    setLanguage(id)
    const { user } = await shown(playing({ world: sampleWorld([], 0, 'BEL') }))
    await user.click(land('NLD'))
    expect(card()).toHaveTextContent(name)
    expect(card()).toHaveTextContent(hint)
  })
})

/** You began in Japan and won South Korea and Taiwan: you can attack North Korea, the Philippines and China. */
const asiaWorld = () => sampleWorld(['KOR', 'TWN'], 0, 'JPN', 'asia')
const loadAsia = () => Promise.resolve(realGeometry('asia'))
const eurasiaWorld = () => sampleWorld(['DEU', 'CZE'], 0, 'POL', 'eurasia')
const loadEurasia = () => Promise.resolve(realGeometry('eurasia'))

describe('the world screen on the map of Asia in Dutch', () => {
  it('says the map’s name in the bar and in the map’s label', async () => {
    await shown(playing({ mapId: 'asia', world: asiaWorld(), load: loadAsia }))
    expect(screen.getByRole('dialog', { name: 'Azië' })).toBeInTheDocument()
    expect(screen.getByText('3 van 48 landen')).toBeInTheDocument()
    expect(
      screen.getByRole('img', {
        name: 'De kaart van Azië. Jij hebt Japan, Taiwan en Zuid-Korea. Je kunt Filipijnen, Noord-Korea en China aanvallen.',
      }),
    ).toBeInTheDocument()
  })

  it('zooms in as far as Asia’s maximum, twice as far as Europe’s', async () => {
    const deepest = async (props: WorldScreenProps) => {
      const { user, unmount } = await shown(props)
      const zoomOut = screen.getByRole('button', { name: 'Uitzoomen' })
      const zoomIn = screen.getByRole('button', { name: 'Inzoomen' })
      for (let step = 0; step < 8; step++) await user.click(zoomOut)
      const whole = viewBoxWidth()
      for (let step = 0; step < 8; step++) await user.click(zoomIn)
      const zoom = whole / viewBoxWidth()
      unmount()
      return zoom
    }
    expect(await deepest(playing())).toBeCloseTo(16)
    expect(
      await deepest(playing({ mapId: 'asia', world: asiaWorld(), load: loadAsia })),
    ).toBeCloseTo(32)
    expect(
      await deepest(playing({ mapId: 'eurasia', world: eurasiaWorld(), load: loadEurasia })),
    ).toBeCloseTo(64)
  })

  it('has a long name in full in the card, and in its button', async () => {
    const { user } = await shown(
      playing({ mapId: 'asia', world: sampleWorld([], 0, 'QAT', 'asia'), load: loadAsia }),
    )
    await user.click(land('ARE'))
    const chosen = within(card())
    expect(
      chosen.getByRole('heading', { name: 'Verenigde Arabische Emiraten' }),
    ).toBeInTheDocument()
    expect(
      chosen.getByRole('button', { name: 'Val Verenigde Arabische Emiraten aan' }),
    ).toBeInTheDocument()
  })
})

describe.each([
  {
    id: 'en',
    heading: 'Asia',
    count: '3 of 48 countries',
    label: /^The map of Asia\. You have Japan, South Korea and Taiwan\./,
    targets: ['North Korea, Medium', 'Philippines, Medium, advice', 'China, Hard'],
    attack: 'Attack North Korea',
    choose: 'Choose your country',
    chooseCount: 'Asia · 48 countries',
    chooseLabel: 'The map of Asia. Choose the country you begin in.',
    list: 'List',
    all: 'All countries',
    small: ['Begin in Singapore', 'Begin in Bahrain', 'Begin in Brunei'],
    begin: 'Begin in Japan',
  },
  {
    id: 'fy',
    heading: 'Aazje',
    count: '3 fan 48 lannen',
    label: /^De kaart fan Aazje\. Do hast Japan, Súd-Korea en Taiwan\./,
    targets: ['Filipinen, Gemiddeld, advys', 'Noard-Korea, Gemiddeld', 'Sina, Dreech'],
    attack: 'Fal Filipinen oan',
    choose: 'Kies dyn lân',
    chooseCount: 'Aazje · 48 lannen',
    chooseLabel: 'De kaart fan Aazje. Kies it lân dêr’t do yn begjinst.',
    list: 'Lyst',
    all: 'Alle lannen',
    small: ['Begjin yn Singapoer', 'Begjin yn Bahrein', 'Begjin yn Brûnei'],
    begin: 'Begjin yn Japan',
  },
] as const)('the world screen on the map of Asia in $id', (texts) => {
  it('says the map’s name in the bar and the map’s label, without Dutch', async () => {
    setLanguage(texts.id)
    await shown(playing({ mapId: 'asia', world: asiaWorld(), load: loadAsia }))
    expect(screen.getByRole('heading', { name: texts.heading })).toBeInTheDocument()
    expect(screen.getByText(texts.count)).toBeInTheDocument()
    expect(theMap()?.getAttribute('aria-label')).toMatch(texts.label)
    expect(dutchLeaks(texts.id)).toEqual([])
  })

  it('goes through the countries you can attack with the tab key, easiest first', async () => {
    setLanguage(texts.id)
    const props = playing({ mapId: 'asia', world: asiaWorld(), load: loadAsia })
    const { user } = await shown(props)
    const targets = [...document.querySelectorAll('path.world-target')].map((path) =>
      path.getAttribute('aria-label'),
    )
    expect(targets).toEqual(texts.targets)
    screen.getByRole('button', { name: texts.targets[0] }).focus()
    await user.keyboard('{Enter}')
    await waitFor(() => {
      expect(within(card()).getByRole('button', { name: texts.attack })).toHaveFocus()
    })
    await user.keyboard('{Enter}')
    expect(props.onAttack).toHaveBeenCalledOnce()
  })

  it('chooses an Asian country, and Lijst has the smallest countries', async () => {
    setLanguage(texts.id)
    const props = choosing({ mapId: 'asia', load: loadAsia })
    const { user } = await shown(props)
    expect(screen.getByRole('heading', { name: texts.choose })).toBeInTheDocument()
    expect(screen.getByText(texts.chooseCount)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: texts.chooseLabel })).toBeInTheDocument()
    expect(document.querySelectorAll('path.world-target')).toHaveLength(48)

    await user.click(screen.getByRole('button', { name: texts.list }))
    const sheet = within(screen.getByRole('dialog', { name: texts.all }))
    for (const name of texts.small) {
      expect(sheet.getByRole('button', { name })).toBeEnabled()
    }
    expect(dutchLeaks(texts.id)).toEqual([])
    await user.keyboard('{Escape}')

    await user.click(land('JPN'))
    await user.click(within(card()).getByRole('button', { name: texts.begin }))
    expect(props.onChoose).toHaveBeenCalledExactlyOnceWith('JPN')
    expect(dutchLeaks(texts.id)).toEqual([])
  })
})

describe.each([
  {
    id: 'nl',
    heading: 'Eurazië',
    count: '3 van 93 landen',
    label: /^De kaart van Europa, Azië en Noord-Afrika\. Jij hebt /,
    chooseCount: 'Eurazië · 93 landen',
    choose: 'Kies je land',
    list: 'Lijst',
    all: 'Alle landen',
    small: ['Begin in Singapore', 'Begin in Bahrein', 'Begin in Malta', 'Begin in Luxemburg'],
    begin: 'Begin in Japan',
  },
  {
    id: 'en',
    heading: 'Eurasia',
    count: '3 of 93 countries',
    label: /^The map of Europe, Asia and North Africa\. You have /,
    chooseCount: 'Eurasia · 93 countries',
    choose: 'Choose your country',
    list: 'List',
    all: 'All countries',
    small: ['Begin in Singapore', 'Begin in Bahrain', 'Begin in Malta', 'Begin in Luxembourg'],
    begin: 'Begin in Japan',
  },
  {
    id: 'fy',
    heading: 'Euraazje',
    count: '3 fan 93 lannen',
    label: /^De kaart fan Europa, Aazje en Noard-Afrika\. Do hast /,
    chooseCount: 'Euraazje · 93 lannen',
    choose: 'Kies dyn lân',
    list: 'Lyst',
    all: 'Alle lannen',
    small: ['Begjin yn Singapoer', 'Begjin yn Bahrein', 'Begjin yn Malta', 'Begjin yn Luxemburch'],
    begin: 'Begjin yn Japan',
  },
] as const)('the world screen on the map of Eurasia in $id', (texts) => {
  it('says the map’s name in the bar and the map’s label, without Dutch', async () => {
    setLanguage(texts.id)
    await shown(playing({ mapId: 'eurasia', world: eurasiaWorld(), load: loadEurasia }))
    expect(screen.getByRole('heading', { name: texts.heading })).toBeInTheDocument()
    expect(screen.getByText(texts.count)).toBeInTheDocument()
    expect(theMap()?.getAttribute('aria-label')).toMatch(texts.label)
    expect(dutchLeaks(texts.id)).toEqual([])
  })

  it('chooses from the 93 countries, and Lijst always has the smallest ones', async () => {
    setLanguage(texts.id)
    const props = choosing({ mapId: 'eurasia', load: loadEurasia })
    const { user } = await shown(props)
    expect(screen.getByText(texts.chooseCount)).toBeInTheDocument()
    expect(document.querySelectorAll('path.world-target')).toHaveLength(93)

    await user.click(screen.getByRole('button', { name: texts.list }))
    const sheet = within(screen.getByRole('dialog', { name: texts.all }))
    for (const name of texts.small) {
      expect(sheet.getByRole('button', { name })).toBeEnabled()
    }
    expect(dutchLeaks(texts.id)).toEqual([])
    await user.keyboard('{Escape}')

    await user.click(land('JPN'))
    await user.click(within(card()).getByRole('button', { name: texts.begin }))
    expect(props.onChoose).toHaveBeenCalledExactlyOnceWith('JPN')
  })
})

describe.each([
  {
    id: 'nl',
    cards: [
      ['ITA', 'Makkelijke start', '13 buurlanden, 5 daarvan makkelijk te verslaan'],
      ['NLD', 'Gemiddelde start', '4 buurlanden, 2 daarvan makkelijk te verslaan'],
      ['EST', 'Moeilijke start', '4 buurlanden, geen daarvan makkelijk te verslaan'],
    ],
    names: ['Italië, Makkelijke start', 'Nederland, Gemiddelde start', 'Estland, Moeilijke start'],
    key: ['Makkelijke start', 'Gemiddelde start', 'Moeilijke start', 'Gekozen'],
    list: 'Lijst',
    all: 'Alle landen',
    oneHard: '1 buurland, niet makkelijk te verslaan',
    oneEasy: '1 buurland, makkelijk te verslaan',
    strength: /Makkelijk ·|Gemiddeld ·|Moeilijk ·|Gewoon|Verdediger|Aanvaller|Wildebras/,
  },
  {
    id: 'en',
    cards: [
      ['ITA', 'Easy start', '13 neighbours, 5 of them easy to beat'],
      ['NLD', 'Medium start', '4 neighbours, 2 of them easy to beat'],
      ['EST', 'Hard start', '4 neighbours, none of them easy to beat'],
    ],
    names: ['Italy, Easy start', 'Netherlands, Medium start', 'Estonia, Hard start'],
    key: ['Easy start', 'Medium start', 'Hard start', 'Chosen'],
    list: 'List',
    all: 'All countries',
    oneHard: '1 neighbour, not easy to beat',
    oneEasy: '1 neighbour, easy to beat',
    strength: /Easy ·|Medium ·|Hard ·|Even|Defender|Attacker|Daredevil/,
  },
  {
    id: 'fy',
    cards: [
      ['ITA', 'Maklike start', '13 buorlannen, 5 dêrfan maklik te ferslaan'],
      ['NLD', 'Gemiddelde start', '4 buorlannen, 2 dêrfan maklik te ferslaan'],
      ['EST', 'Drege start', '4 buorlannen, gjin dêrfan maklik te ferslaan'],
    ],
    names: ['Itaalje, Maklike start', 'Nederlân, Gemiddelde start', 'Estlân, Drege start'],
    key: ['Maklike start', 'Gemiddelde start', 'Drege start', 'Keazen'],
    list: 'Lyst',
    all: 'Alle lannen',
    oneHard: '1 buorlân, net maklik te ferslaan',
    oneEasy: '1 buorlân, maklik te ferslaan',
    strength: /Maklik ·|Gemiddeld ·|Dreech ·|Gewoan|Ferdigener|Oanfaller|Wyldebras/,
  },
] as const)('how hard a start is, when you choose your country, in $id', (texts) => {
  it('says it on the card, with the neighbours, and not how the bot plays', async () => {
    setLanguage(texts.id)
    const { user } = await shown(choosing())
    for (const [code, start, neighbours] of texts.cards) {
      await user.click(land(code))
      const chosen = within(card())
      expect(chosen.getByText(start)).toBeInTheDocument()
      expect(chosen.getByText(neighbours)).toBeInTheDocument()
      expect(card().textContent).not.toMatch(texts.strength)
    }
    if (texts.id !== 'nl') expect(dutchLeaks(texts.id)).toEqual([])
  })

  it('names the countries of the map with it, and colours them by it', async () => {
    setLanguage(texts.id)
    await shown(choosing())
    for (const name of texts.names) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
    // Italy's bot is hard, the Netherlands' and Estonia's are easy.
    expect(land('ITA')).toHaveAttribute('data-level', 'easy')
    expect(land('NLD')).toHaveAttribute('data-level', 'medium')
    expect(land('EST')).toHaveAttribute('data-level', 'hard')
    expect(document.querySelector('path.world-sea[data-code="EST"]')).toHaveAttribute(
      'data-level',
      'hard',
    )
  })

  it('says it in the rows and the key of Lijst', async () => {
    setLanguage(texts.id)
    const { user } = await shown(choosing())
    await user.click(screen.getByRole('button', { name: texts.list }))
    const dialog = screen.getByRole('dialog', { name: texts.all })
    const key = within(dialog).getAllByRole('list')[0]
    if (!key) throw new Error('no key')
    expect(
      within(key)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(texts.key)
    const rows = [...dialog.querySelectorAll('.world-row-level')].map((each) => each.textContent)
    expect(rows).toHaveLength(47)
    // By name the first row is Albania's in all three languages, an easy start.
    expect(rows[0]).toBe(texts.cards[0][1])
    expect(new Set(rows)).toEqual(new Set(texts.cards.map(([, start]) => start)))
    expect(dialog.textContent).not.toMatch(texts.strength)
    if (texts.id !== 'nl') expect(dutchLeaks(texts.id)).toEqual([])
  })

  it('says one neighbour in its own words, easy to beat or not', async () => {
    setLanguage(texts.id)
    const mongolia = await shown(choosing({ mapId: 'asia', load: loadAsia }))
    await mongolia.user.click(land('MNG'))
    expect(within(card()).getByText(texts.oneHard)).toBeInTheDocument()
    mongolia.unmount()
    // No country of either map has a single neighbour that is easy, so a map is made up.
    const map = EUROPE.map((country) =>
      country.code === 'PRT' ? { ...country, land: ['BEL'], sea: [] } : country,
    )
    const { user } = await shown(choosing({ map }))
    await user.click(land('PRT'))
    expect(within(card()).getByText(texts.oneEasy)).toBeInTheDocument()
  })
})

describe('the colours while a world is played', () => {
  it('are the bot’s strength, not how hard a start a country is', async () => {
    await shown(playing())
    // France is an easy start with a hard bot.
    expect(land('FRA')).toHaveAttribute('data-level', 'hard')
  })
})

describe('the screen while a game is played', () => {
  it('shows a country you conquered in your own colour once the world changes', async () => {
    const { rerender } = render(<WorldScreen {...playing()} />)
    await mapDrawn()
    expect(land('FRA')).toHaveAttribute('data-holder', 'bot')
    await act(async () => {
      rerender(<WorldScreen {...playing({ world: sampleWorld(['BEL', 'FRA']) })} />)
      await Promise.resolve()
    })
    expect(land('FRA')).toHaveAttribute('data-holder', 'me')
    expect(screen.getByText('3 van 47 landen')).toBeInTheDocument()
  })
})
