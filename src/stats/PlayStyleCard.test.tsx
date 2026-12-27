import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { dutchLeaks } from '../i18n/testing.ts'
import { setLanguage } from '../i18n/store.ts'
import { navigate } from '../online/route.ts'
import { exampleGames } from './exampleGames.ts'
import { PlayStyleCard } from './PlayStyleCard.tsx'
import { clearRecordedGames, recordGame, takeWantedBot } from './playStyleRecord.ts'

const keep = (games: readonly Parameters<typeof recordGame>[0][]) => {
  // Oldest first, so that the first of the list is the newest.
  for (const game of [...games].reverse()) recordGame(game)
}

afterEach(() => {
  clearRecordedGames()
  window.history.replaceState(null, '', '/')
})

describe('PlayStyleCard', () => {
  it('is still there without games, and says how many are needed and which games count', () => {
    render(<PlayStyleCard />)
    const card = screen.getByRole('region', { name: 'Zo speel jij' })
    expect(card).toHaveTextContent('Nog 3 spellen nodig.')
    expect(card).toHaveTextContent('Bewaard op dit toestel: 0 van 3.')
    expect(card).toHaveTextContent('Spellen met bom en gum tellen niet mee.')
    expect(card).toHaveTextContent('Spellen met schildknapen tellen niet mee.')
    expect(card).toHaveTextContent('Je moet zelf genoeg zetten doen: vijf, of drie op 3×3.')
    expect(card).toHaveTextContent(
      'Op één scherm kies je onder “Wie ben jij?” wie je bent. Bij “Niemand van ons” wordt niets bewaard.',
    )
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('counts down with one and two games, in singular and plural', () => {
    keep(exampleGames({ level: 'medium', character: 'builder' }, 1))
    const { rerender } = render(<PlayStyleCard />)
    expect(screen.getByRole('region')).toHaveTextContent('Nog 2 spellen nodig.')
    expect(screen.getByRole('region')).toHaveTextContent('Bewaard op dit toestel: 1 van 3.')
    keep(exampleGames({ level: 'medium', character: 'attacker' }, 1))
    rerender(<PlayStyleCard />)
    expect(screen.getByRole('region')).toHaveTextContent('Nog 1 spel nodig.')
  })

  it('is the empty card again, needing three, once the record is cleared', () => {
    keep(exampleGames({ level: 'medium', character: 'builder' }, 5))
    render(<PlayStyleCard />)
    expect(screen.getByRole('region')).toHaveTextContent('Voorlopig')
    act(() => {
      clearRecordedGames()
    })
    expect(screen.getByRole('region')).toHaveTextContent('Nog 3 spellen nodig.')
  })

  it('says a guess at the character and the level in words, marked voorlopig below eight games', () => {
    keep(exampleGames({ level: 'medium', character: 'builder' }, 5))
    render(<PlayStyleCard />)
    const card = screen.getByRole('region', { name: 'Zo speel jij' })
    expect(card).toHaveTextContent('Lijkt het meest op het karakter Bouwer.')
    expect(card).toHaveTextContent('Speelt als een Gemiddelde bot.')
    expect(card).toHaveTextContent('Voorlopig: gebaseerd op je laatste 5 spellen.')
    expect(card).not.toHaveTextContent('nog niet zeker')
  })

  it('is no longer voorlopig with eight games', () => {
    keep(exampleGames({ level: 'medium', character: 'attacker' }, 8))
    render(<PlayStyleCard />)
    const card = screen.getByRole('region', { name: 'Zo speel jij' })
    expect(card).toHaveTextContent('Gebaseerd op je laatste 8 spellen.')
    expect(card).not.toHaveTextContent('Voorlopig')
  })

  it('adds "nog niet zeker" when the level is Makkelijk', () => {
    keep(exampleGames({ level: 'easy', character: 'defender' }, 8))
    render(<PlayStyleCard />)
    expect(screen.getByText(/Speelt als een Makkelijke bot/)).toBeVisible()
    expect(screen.getByText(/maar dat is nog niet zeker/)).toBeVisible()
  })

  it('has a button for a bot that plays like this, which the screen against bots takes', async () => {
    keep(exampleGames({ level: 'medium', character: 'builder' }, 8))
    render(<PlayStyleCard />)
    await userEvent.click(screen.getByRole('button', { name: 'Speel tegen een bot die zo speelt' }))
    expect(window.location.pathname).toBe('/bot')
    expect(takeWantedBot()).toEqual({ level: 'medium', character: 'builder' })
    navigate('/')
  })

  it('reaches the button with the keyboard', async () => {
    keep(exampleGames({ level: 'medium', character: 'builder' }, 8))
    render(<PlayStyleCard />)
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'Speel tegen een bot die zo speelt' })).toHaveFocus()
  })

  it.each(['en', 'fy'] as const)('is all in %s', (language) => {
    setLanguage(language)
    keep(exampleGames({ level: 'medium', character: 'builder' }, 5))
    render(<PlayStyleCard />)
    expect(screen.getByRole('region')).toBeVisible()
    expect(dutchLeaks(language)).toEqual([])
  })

  it('says it in English', () => {
    setLanguage('en')
    keep(exampleGames({ level: 'medium', character: 'builder' }, 5))
    render(<PlayStyleCard />)
    const card = screen.getByRole('region', { name: 'How you play' })
    expect(card).toHaveTextContent('Looks most like the Builder character.')
    expect(card).toHaveTextContent('Plays like a Medium bot.')
    expect(card).toHaveTextContent('Preliminary: based on your last 5 games.')
  })

  it('says it in Frisian', () => {
    setLanguage('fy')
    keep(exampleGames({ level: 'medium', character: 'builder' }, 5))
    render(<PlayStyleCard />)
    const card = screen.getByRole('region', { name: 'Sa spylje do' })
    expect(card).toHaveTextContent('Liket it measte op it karakter Bouwer.')
    expect(card).toHaveTextContent('Foarriedich: basearre op dyn lêste 5 spultsjes.')
  })
})

describe('PlayStyleCard without a guess in other languages', () => {
  it.each([
    ['en', 'How you play', '3 more games needed.', 'Games with squires don’t count.'],
    ['fy', 'Sa spylje do', 'Noch 3 spultsjes nedich.', 'Spultsjes mei skyldknapen telle net mei.'],
  ] as const)('says it in %s', (language, title, need, squires) => {
    setLanguage(language)
    render(<PlayStyleCard />)
    const card = screen.getByRole('region', { name: title })
    expect(card).toHaveTextContent(need)
    expect(card).toHaveTextContent(squires)
    expect(dutchLeaks(language)).toEqual([])
  })
})
