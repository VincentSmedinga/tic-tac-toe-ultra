import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClientMessage, ErrorCode, StateMessage } from '../../shared/protocol.ts'
import type { MapId } from '../../shared/world/maps.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import { realGeometry } from '../world/testMap.ts'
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
    beginChina: 'Begin in China',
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
    beginChina: 'Begin in China',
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
    beginChina: 'Begjin yn Sina',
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
    await user.click(land('CHN'))
    await user.click(within(map).getByRole('button', { name: text.beginChina }))
    expect(send).toHaveBeenCalledWith({ type: 'choose-country', country: 'CHN' })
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
