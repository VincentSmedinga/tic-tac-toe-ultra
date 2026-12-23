import { render, screen } from '@testing-library/react'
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
  it('shows nothing without games, and nothing with fewer than three', () => {
    const { container, rerender } = render(<PlayStyleCard />)
    expect(container).toBeEmptyDOMElement()
    keep(exampleGames({ level: 'medium', character: 'builder' }, 2))
    rerender(<PlayStyleCard />)
    expect(container).toBeEmptyDOMElement()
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
