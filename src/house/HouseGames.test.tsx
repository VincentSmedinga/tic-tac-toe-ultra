import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HouseState } from '../../shared/house-protocol.ts'
import type { GameSummary } from '../../shared/protocol.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import { HouseView } from './HousePage.tsx'

/** Anna (you) is free; Bas and Cor play a game in room BCDF, which Dirk watches. */
function house(status: 'free' | 'playing' = 'free'): HouseState {
  return {
    type: 'state',
    code: '123456',
    you: 'a',
    members: [
      { id: 'a', name: 'Anna', shape: 'heart', status },
      { id: 'b', name: 'Bas', shape: 'cross', status: 'playing' },
      { id: 'c', name: 'Cor', shape: 'circle', status: 'playing' },
      { id: 'd', name: 'Dirk', shape: 'moon', status: 'watching' },
    ],
    games: [
      {
        room: 'BCDF',
        field: { width: 7, height: 7, winLength: 5 },
        players: ['b', 'c'],
        guests: ['d'],
      },
    ],
    played: 1,
  }
}

const PLAYED: GameSummary[] = [
  {
    id: 'playedplayedplay',
    finishedAt: Date.UTC(2026, 11, 9, 19, 30),
    players: [
      { id: 'cross', name: 'Bas' },
      { id: 'circle', name: 'Cor' },
    ],
    result: { kind: 'won', winner: 'circle' },
    width: 3,
    height: 3,
    moves: 7,
  },
]

afterEach(() => {
  window.history.pushState(null, '', '/')
})

describe('the games of a house', () => {
  it('lists the games being played, with who plays, the field and who watches', () => {
    render(<HouseView state={house()} send={vi.fn()} played={PLAYED} />)
    const playing = screen.getByRole('list', { name: 'Nu bezig' })
    const [game] = within(playing).getAllByRole('listitem')
    expect(game).toHaveTextContent('Bas')
    expect(game).toHaveTextContent('Cor')
    expect(game).toHaveTextContent('7 × 7, vijf op een rij · 1 kijkt mee')
  })

  it('goes to the room of a game to watch it', async () => {
    render(<HouseView state={house()} send={vi.fn()} played={[]} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Kijk mee met Bas en Cor' }))
    expect(window.location.pathname).toBe('/kamer/BCDF')
  })

  it('offers no "Kijk mee" to somebody who plays', () => {
    render(<HouseView state={house('playing')} send={vi.fn()} played={[]} />)
    expect(screen.queryByRole('button', { name: /Kijk mee/ })).toBeNull()
  })

  it('lists the played games with who won, each a link to watch it again', () => {
    render(<HouseView state={house()} send={vi.fn()} played={PLAYED} />)
    const played = screen.getByRole('list', { name: 'Gespeeld' })
    const link = within(played).getByRole('link')
    expect(link).toHaveAttribute('href', '/spel/playedplayedplay')
    expect(link).toHaveTextContent(/Cor \(cirkel\) heeft gewonnen/)
  })

  it('shows nothing while the house has no games', () => {
    const state = { ...house(), games: [], played: 0 }
    render(<HouseView state={state} send={vi.fn()} played={[]} />)
    expect(screen.queryByRole('heading', { name: 'Spellen in het huis' })).toBeNull()
  })

  it('says so when the played games could not be fetched', () => {
    render(<HouseView state={house()} send={vi.fn()} played={null} playedFailed />)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'De gespeelde spellen zijn nu niet op te halen.',
    )
  })
})

describe.each([
  {
    language: 'en',
    title: 'Games in the house',
    playing: 'Being played',
    played: 'Played',
    field: '7 × 7, five in a row · 1 watching',
    watch: 'Watch Bas and Cor',
    won: /Cor \(circle\) won/,
  },
  {
    language: 'fy',
    title: 'Spultsjes yn it hûs',
    playing: 'No dwaande',
    played: 'Spile',
    field: '7 × 7, fiif op in rige · 1 sjocht mei',
    watch: 'Sjoch mei by Bas en Cor',
    won: /Cor \(.+\) hat wûn/,
  },
] as const)(
  'the games of a house in $language',
  ({ language, title, playing, played, field, watch, won }) => {
    afterEach(() => {
      setLanguage('nl')
    })

    it('lists the games being played and the played ones in the language', () => {
      setLanguage(language)
      render(<HouseView state={house()} send={vi.fn()} played={PLAYED} />)
      expect(screen.getByRole('heading', { name: title })).toBeVisible()
      expect(
        within(screen.getByRole('list', { name: playing })).getByRole('listitem'),
      ).toHaveTextContent(field)
      expect(screen.getByRole('button', { name: watch })).toBeVisible()
      expect(
        within(screen.getByRole('list', { name: played })).getByRole('link'),
      ).toHaveTextContent(won)
      expect(dutchLeaks(language)).toEqual([])
    })
  },
)
