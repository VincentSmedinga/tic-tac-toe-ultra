import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClientMessage, ErrorCode, StateMessage } from '../../shared/protocol.ts'
import type { MapId } from '../../shared/world/maps.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import { realGeometry } from '../world/testMap.ts'
import { dominatingCountries } from './testCountries.ts'
import { WorldLobby } from './WorldLobby.tsx'

const load = (id: MapId = 'europe') => Promise.resolve(realGeometry(id))
const FIELD = { width: 7, height: 7, winLength: 5 }

type Player = StateMessage['players'][number]
const anna: Player = { id: 'X', name: 'Anna', shape: 'cross', connected: true }
const sanne: Player = { id: 'O', name: 'Sanne', shape: 'circle', connected: true }
const ties: Player = { id: '3', connected: true }

function lobby(
  players: Player[],
  countries: Record<string, string>,
  you = 'X',
  world?: string,
  map: MapId = 'europe',
): StateMessage {
  return {
    type: 'state',
    code: 'BCDF',
    you,
    field: FIELD,
    seats: 3,
    round: 0,
    players,
    moves: [],
    lobby: { map, countries, ...(world === undefined ? {} : { world }) },
  }
}

function shown(state: StateMessage, refused: ErrorCode | null = null) {
  const send = vi.fn<(message: ClientMessage) => void>()
  const user = userEvent.setup()
  render(<WorldLobby state={state} send={send} refused={refused} load={load} />)
  return { send, user }
}

const land = (code: string) => {
  const found = document.querySelector(`.world path.world-land[data-code="${code}"]`)
  if (!found) throw new Error(`no land for ${code}`)
  return found
}

afterEach(() => {
  setLanguage('nl')
})

describe.each([
  {
    language: 'nl',
    field: 'Wereld · Europa · veld: 7 × 7, vijf op een rij · 3 spelers',
    pick: 'Kies op de kaart',
    choose: 'Kies je land',
    begin: 'Begin in België',
    takenBy: 'Gekozen door Sanne',
    you: 'Jij',
    choosing: 'Kiest nog een land',
    countries: ['Nederland', 'Duitsland'],
    tip: 'Een land dat al gekozen is, kan niet meer. Start kan als iedereen een land heeft.',
    start: 'Start de wereld',
    pickCountry: 'Kies het land waar je in begint.',
    others: 'Kruis kiest nog…',
    startNow: 'Er is nog 1 plek vrij. Start de wereld, of wacht op meer spelers.',
    waitHost: 'Wachten tot Anna de wereld start…',
    map: 'De kaart van Europa en Noord-Afrika. Gekozen: Nederland door Jij en Duitsland door Sanne.',
    refused: 'Dat land heeft iemand anders net gekozen. Kies een ander land.',
    going: 'De wereld is begonnen. Je gaat ernaartoe…',
    asiaField: 'Wereld · Azië · veld: 7 × 7, vijf op een rij · 3 spelers',
    asiaMap: 'De kaart van Azië. Gekozen: Japan door Jij en India door Sanne.',
    asiaCount: 'Azië · 48 landen',
    beginTurkey: 'Begin in Turkije',
    eurasiaField: 'Wereld · Eurazië · veld: 7 × 7, vijf op een rij · 3 spelers',
    eurasiaMap:
      'De kaart van Europa, Azië en Noord-Afrika. Gekozen: Nederland door Jij en Japan door Sanne.',
    eurasiaCount: 'Eurazië · 93 landen',
  },
  {
    language: 'en',
    field: 'World · Europe · field: 7 × 7, five in a row · 3 players',
    pick: 'Choose on the map',
    choose: 'Choose your country',
    begin: 'Begin in Belgium',
    takenBy: 'Chosen by Sanne',
    you: 'You',
    choosing: 'Still choosing a country',
    countries: ['Netherlands', 'Germany'],
    tip: 'A country that is already chosen can’t be chosen again. The world can start once everybody has a country.',
    start: 'Start the world',
    pickCountry: 'Choose the country you begin in.',
    others: 'Cross is still choosing…',
    startNow: 'There is 1 seat left. Start the world, or wait for more players.',
    waitHost: 'Waiting for Anna to start the world…',
    map: 'The map of Europe and North Africa. Chosen: Netherlands by You and Germany by Sanne.',
    refused: 'Somebody else has just chosen that country. Choose another one.',
    going: 'The world has started. Taking you there…',
    asiaField: 'World · Asia · field: 7 × 7, five in a row · 3 players',
    asiaMap: 'The map of Asia. Chosen: Japan by You and India by Sanne.',
    asiaCount: 'Asia · 48 countries',
    beginTurkey: 'Begin in Turkey',
    eurasiaField: 'World · Eurasia · field: 7 × 7, five in a row · 3 players',
    eurasiaMap:
      'The map of Europe, Asia and North Africa. Chosen: Netherlands by You and Japan by Sanne.',
    eurasiaCount: 'Eurasia · 93 countries',
  },
  {
    language: 'fy',
    field: 'Wrâld · Europa · fjild: 7 × 7, fiif op in rige · 3 spilers',
    pick: 'Kies op de kaart',
    choose: 'Kies dyn lân',
    begin: 'Begjin yn België',
    takenBy: 'Keazen troch Sanne',
    you: 'Do',
    choosing: 'Kiest noch in lân',
    countries: ['Nederlân', 'Dútslân'],
    tip: 'In lân dat al keazen is, kin net mear. Starte kin as elkenien in lân hat.',
    start: 'Start de wrâld',
    pickCountry: 'Kies it lân dêr’tst yn begjinst.',
    others: 'Krús kiest noch…',
    startNow: 'Der is noch 1 plak frij. Start de wrâld, of wachtsje op mear spilers.',
    waitHost: 'Wachtsje oant Anna de wrâld start…',
    map: 'De kaart fan Europa en Noard-Afrika. Keazen: Nederlân troch Do en Dútslân troch Sanne.',
    refused: 'Dat lân hat in oar krekt keazen. Kies in oar lân.',
    going: 'De wrâld is begûn. Do giest dernei ta…',
    asiaField: 'Wrâld · Aazje · fjild: 7 × 7, fiif op in rige · 3 spilers',
    asiaMap: 'De kaart fan Aazje. Keazen: Japan troch Do en Yndia troch Sanne.',
    asiaCount: 'Aazje · 48 lannen',
    beginTurkey: 'Begjin yn Turkije',
    eurasiaField: 'Wrâld · Euraazje · fjild: 7 × 7, fiif op in rige · 3 spilers',
    eurasiaMap:
      'De kaart fan Europa, Aazje en Noard-Afrika. Keazen: Nederlân troch Do en Japan troch Sanne.',
    eurasiaCount: 'Euraazje · 93 lannen',
  },
] as const)('the room of a world in $language', (text) => {
  const { language } = text

  it('lets you pick the country you begin in on the map', async () => {
    setLanguage(language)
    const { send, user } = shown(lobby([anna, sanne], {}))
    expect(screen.getByText(text.field)).toBeVisible()
    expect(screen.getByText(text.pickCountry)).toBeVisible()
    expect(screen.getByText(text.tip)).toBeVisible()
    expect(screen.getAllByText(text.choosing)).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: text.pick }))
    const map = await screen.findByRole('dialog', { name: text.choose })
    await waitFor(() => {
      expect(map.querySelector('svg.world-map')).not.toBeNull()
    })
    await user.click(land('BEL'))
    await user.click(within(map).getByRole('button', { name: text.begin }))
    expect(send).toHaveBeenCalledWith({ type: 'choose-country', country: 'BEL' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(dutchLeaks(language)).toEqual([])
  })

  it('shows a country somebody has as theirs, which you can’t pick', async () => {
    setLanguage(language)
    const { send, user } = shown(lobby([anna, sanne], { X: 'NLD', O: 'DEU' }))
    const rows = screen.getAllByRole('listitem').filter((row) => row.classList.contains('player'))
    expect(rows[0]).toHaveTextContent(`${text.you}${text.countries[0]}`)
    expect(rows[1]).toHaveTextContent(`Sanne${text.countries[1]}`)
    // The small map says in words what it shows in colours.
    expect(await screen.findByRole('img', { name: text.map })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: text.pick }))
    const map = await screen.findByRole('dialog', { name: text.choose })
    await waitFor(() => {
      expect(map.querySelector('svg.world-map')).not.toBeNull()
    })
    await user.click(land('DEU'))
    expect(within(map).getByText(text.takenBy)).toBeVisible()
    expect(within(map).queryByRole('button', { name: /Duitsland|Germany|Dútslân/ })).toBeNull()
    expect(send).not.toHaveBeenCalled()
    // Your own country is free to you: you may pick it again, or another one.
    expect(land('NLD').getAttribute('data-holder')).not.toBe('player')
    expect(dutchLeaks(language)).toEqual([])
  })

  it('is on the map of the room, Asia, and lets you pick a country of Asia (#182)', async () => {
    setLanguage(language)
    const { send, user } = shown(
      lobby([anna, sanne], { X: 'JPN', O: 'IND' }, 'X', undefined, 'asia'),
    )
    expect(screen.getByText(text.asiaField)).toBeVisible()
    expect(await screen.findByRole('img', { name: text.asiaMap })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: text.pick }))
    const map = await screen.findByRole('dialog', { name: text.choose })
    expect(within(map).getByText(text.asiaCount)).toBeVisible()
    await waitFor(() => {
      expect(map.querySelector('svg.world-map')).not.toBeNull()
    })
    // Asia's countries, and none of Europe's.
    expect(document.querySelector('.world path.world-land[data-code="NLD"]')).toBeNull()
    await user.click(land('TUR'))
    await user.click(within(map).getByRole('button', { name: text.beginTurkey }))
    expect(send).toHaveBeenCalledWith({ type: 'choose-country', country: 'TUR' })
    expect(dutchLeaks(language)).toEqual([])
  })

  it('is on the map of the room, Eurasia, with the countries of both halves to pick from', async () => {
    setLanguage(language)
    const { send, user } = shown(
      lobby([anna, sanne], { X: 'NLD', O: 'JPN' }, 'X', undefined, 'eurasia'),
    )
    expect(screen.getByText(text.eurasiaField)).toBeVisible()
    expect(await screen.findByRole('img', { name: text.eurasiaMap })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: text.pick }))
    const map = await screen.findByRole('dialog', { name: text.choose })
    expect(within(map).getByText(text.eurasiaCount)).toBeVisible()
    await waitFor(() => {
      expect(map.querySelector('svg.world-map')).not.toBeNull()
    })
    expect(document.querySelector('.world path.world-land[data-code="NLD"]')).not.toBeNull()
    expect(document.querySelector('.world path.world-land[data-code="JPN"]')).not.toBeNull()
    await user.click(land('TUR'))
    await user.click(within(map).getByRole('button', { name: text.beginTurkey }))
    expect(send).toHaveBeenCalledWith({ type: 'choose-country', country: 'TUR' })
    expect(dutchLeaks(language)).toEqual([])
  })

  it('starts the world once everybody has a shape and a country, and says what it waits for', async () => {
    setLanguage(language)
    const waiting = shown(lobby([anna, sanne, ties], { X: 'NLD', O: 'DEU' }))
    const start = screen.getByRole('button', { name: text.start })
    expect(start).toHaveAttribute('aria-disabled', 'true')
    expect(start).toHaveAccessibleDescription(/.+/)
    await waiting.user.click(start)
    expect(waiting.send).not.toHaveBeenCalled()
    expect(dutchLeaks(language)).toEqual([])
  })

  it('starts when the first seat says so, and only the first seat can', async () => {
    setLanguage(language)
    const ready = lobby([anna, sanne], { X: 'NLD', O: 'DEU' })
    const { send, user } = shown(ready)
    expect(screen.getByRole('status')).toHaveTextContent(text.startNow)
    await user.click(screen.getByRole('button', { name: text.start }))
    expect(send).toHaveBeenCalledWith({ type: 'start' })
  })

  it('tells the others who starts, and what the room refused', () => {
    setLanguage(language)
    shown(lobby([anna, sanne], { X: 'NLD', O: 'DEU' }, 'O'), 'country-taken')
    expect(screen.queryByRole('button', { name: text.start })).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent(text.waitHost)
    expect(screen.getByRole('alert')).toHaveTextContent(text.refused)
    expect(dutchLeaks(language)).toEqual([])
  })

  it('says that the world has started, with nothing left to choose', () => {
    setLanguage(language)
    shown(lobby([anna, sanne], { X: 'NLD', O: 'DEU' }, 'X', 'world00000000001'))
    expect(screen.getByRole('status')).toHaveTextContent(text.going)
    expect(screen.queryByRole('button', { name: text.start })).toBeNull()
    expect(screen.getByRole('button', { name: text.pick })).toBeDisabled()
  })
})

describe('who is still choosing', () => {
  it('names the players without a country, by their shape when they typed no name', () => {
    const circle: Player = { id: 'O', shape: 'circle', connected: true }
    shown(lobby([anna, circle], { X: 'NLD' }))
    expect(screen.getByRole('status')).toHaveTextContent('Cirkel kiest nog…')
  })
})

describe.each([
  {
    language: 'nl',
    list: 'Lijst',
    all: 'Alle landen',
    card: 'Dit land grenst aan Duitsland, het land van Sanne. Kies een ander land.',
    row: 'België, niet te kiezen: grenst aan het land van Sanne',
    refused: 'Dat land grenst aan het land van iemand anders. Kies een ander land.',
    none: 'Geen land vrij dat je kunt kiezen. Vraag iemand een ander land te nemen.',
    begin: 'Begin in Spanje',
  },
  {
    language: 'en',
    list: 'List',
    all: 'All countries',
    card: 'This country borders Germany, the country of Sanne. Choose another one.',
    row: 'Belgium, can’t be chosen: it borders the country of Sanne',
    refused: 'That country borders somebody else’s country. Choose another one.',
    none: 'No country is free that you can choose. Ask somebody to take another country.',
    begin: 'Begin in Spain',
  },
  {
    language: 'fy',
    list: 'Lyst',
    all: 'Alle lannen',
    card: 'Dit lân grinzget oan Dútslân, it lân fan Sanne. Kies in oar lân.',
    row: 'België, net te kiezen: grinzget oan it lân fan Sanne',
    refused: 'Dat lân grinzget oan it lân fan in oar. Kies in oar lân.',
    none: 'Gjin lân frij dat do kieze kinst. Freegje immen in oar lân te nimmen.',
    begin: 'Begjin yn Spanje',
  },
] as const)('a country next to another player’s country in $language (#258)', (text) => {
  const { language } = text

  async function choosingOn(countries: Record<string, string>) {
    setLanguage(language)
    const shownLobby = shown(lobby([anna, sanne], countries))
    await shownLobby.user.click(
      screen.getByRole('button', { name: /Kies op de kaart|Choose on the map/ }),
    )
    const map = await screen.findByRole('dialog')
    await waitFor(() => {
      expect(map.querySelector('svg.world-map')).not.toBeNull()
    })
    return { ...shownLobby, map }
  }

  it('is hatched, says why on its card and has no button', async () => {
    const { send, user, map } = await choosingOn({ O: 'DEU' })
    expect(map.querySelector('.world-near[data-code="BEL"]')).not.toBeNull()
    expect(map.querySelector('.world-near[data-code="DNK"]')).not.toBeNull()
    expect(map.querySelector('.world-near[data-code="ESP"]')).toBeNull()
    expect(map.querySelector('.world-near[data-code="DEU"]')).toBeNull()
    await user.click(land('BEL'))
    expect(within(map).getByText(text.card)).toBeVisible()
    expect(within(map).queryByRole('button', { name: /^(Begin in|Begjin yn) / })).toBeNull()
    expect(send).not.toHaveBeenCalled()
    expect(dutchLeaks(language)).toEqual([])
  })

  it('is not a stop on the keyboard, and the list names it as blocked', async () => {
    const { send, user, map } = await choosingOn({ O: 'DEU' })
    const targets = [...map.querySelectorAll('path.world-target')].map((each) =>
      each.getAttribute('data-code'),
    )
    expect(targets).not.toContain('BEL')
    expect(targets).toContain('ESP')
    await user.click(within(map).getByRole('button', { name: text.list }))
    const sheet = within(await screen.findByRole('dialog', { name: text.all }))
    const row = sheet.getByRole('button', { name: text.row })
    expect(row).toHaveAttribute('aria-disabled', 'true')
    await user.click(row)
    expect(send).not.toHaveBeenCalled()
    // The reason is in the row, for anybody who reads the list.
    expect(row.closest('li')).toHaveTextContent(text.card)
  })

  it('lets you pick your own country again, and one that is free', async () => {
    const { send, user, map } = await choosingOn({ X: 'ESP', O: 'DEU' })
    await user.click(land('ESP'))
    await user.click(within(map).getByRole('button', { name: text.begin }))
    expect(send).toHaveBeenCalledWith({ type: 'choose-country', country: 'ESP' })
  })

  it('says what the room refused when a pick was too near after all', () => {
    setLanguage(language)
    shown(lobby([anna, sanne], { O: 'DEU' }), 'country-near')
    expect(screen.getByRole('alert')).toHaveTextContent(text.refused)
    expect(dutchLeaks(language)).toEqual([])
  })

  it('says so when no country is left that you may choose', () => {
    setLanguage(language)
    const others: Player[] = dominatingCountries().map((_, index) => ({
      id: `p${String(index)}`,
      name: `P${String(index)}`,
      shape: 'circle',
      connected: true,
    }))
    const countries = Object.fromEntries(
      dominatingCountries().map((country, index) => [`p${String(index)}`, country]),
    )
    shown(lobby([anna, ...others], countries))
    expect(screen.getByText(text.none)).toBeVisible()
  })

  it('says nothing of it while a country is left', () => {
    setLanguage(language)
    shown(lobby([anna, sanne], { O: 'DEU' }))
    expect(screen.queryByText(text.none)).toBeNull()
  })
})
