import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { dutchLeaks } from '../i18n/testing.ts'
import { resetLanguage, setLanguage } from '../i18n/store.ts'
import { getName } from '../online/identity.ts'
import { exampleGames } from '../stats/exampleGames.ts'
import { clearRecordedGames, getRecordedGames, recordGame } from '../stats/playStyleRecord.ts'
import { SettingsPage } from './SettingsPage.tsx'

afterEach(() => {
  window.localStorage.clear()
  resetLanguage()
})

describe('SettingsPage', () => {
  it('has "Wis mijn speelstijl" only while games are kept, and wipes them', async () => {
    const { rerender } = render(<SettingsPage />)
    expect(screen.queryByRole('button', { name: 'Wis mijn speelstijl' })).not.toBeInTheDocument()
    for (const game of exampleGames({ level: 'medium', character: 'builder' }, 4)) recordGame(game)
    rerender(<SettingsPage />)
    await userEvent.click(screen.getByRole('button', { name: 'Wis mijn speelstijl' }))
    expect(getRecordedGames()).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Wis mijn speelstijl' })).not.toBeInTheDocument()
    clearRecordedGames()
  })

  it('has a card of its own for the kept games, with the number and a link to the guess', () => {
    const { rerender } = render(<SettingsPage />)
    expect(screen.queryByRole('region', { name: 'Bewaarde spellen' })).not.toBeInTheDocument()
    for (const game of exampleGames({ level: 'medium', character: 'builder' }, 2)) recordGame(game)
    rerender(<SettingsPage />)
    const card = within(screen.getByRole('region', { name: 'Bewaarde spellen' }))
    expect(card.getByText('Dit toestel bewaart nu 2 spellen.')).toBeVisible()
    expect(card.getByRole('link', { name: 'Bekijk hoe je speelt' })).toHaveAttribute(
      'href',
      '/statistieken',
    )
    // Not the title of the guess: that card is on Statistieken.
    expect(screen.queryByRole('region', { name: 'Zo speel jij' })).not.toBeInTheDocument()
    clearRecordedGames()
  })

  it('has how the game looks, the language, the name and the way to the page about the game', () => {
    render(<SettingsPage />)
    expect(screen.getByRole('heading', { level: 2, name: 'Instellingen' })).toBeVisible()
    const looks = within(screen.getByRole('region', { name: 'Uiterlijk' }))
    expect(looks.getByRole('group', { name: 'Thema' })).toBeVisible()
    expect(looks.getByRole('group', { name: 'Licht of donker' })).toBeVisible()
    expect(looks.getByRole('group', { name: 'Animaties' })).toBeVisible()
    expect(screen.getByRole('group', { name: 'Taal' })).toBeVisible()
    expect(screen.getByRole('textbox', { name: 'Je naam (hoeft niet)' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Hoe werkt het spel?' })).toHaveAttribute(
      'href',
      '/info',
    )
    // Over moved to the page about the game.
    expect(screen.queryByRole('region', { name: 'Over' })).not.toBeInTheDocument()
    expect(screen.queryByText('Versie dev')).not.toBeInTheDocument()
  })

  it('keeps the name as it is typed, for the rooms to use', async () => {
    render(<SettingsPage />)
    await userEvent
      .setup()
      .type(screen.getByRole('textbox', { name: 'Je naam (hoeft niet)' }), 'Eva')
    expect(getName()).toBe('Eva')
  })

  it('shows the name that is kept', () => {
    window.localStorage.setItem('tic-tac-toe-ultra.name', 'Sam')
    render(<SettingsPage />)
    expect(screen.getByRole('textbox', { name: 'Je naam (hoeft niet)' })).toHaveValue('Sam')
  })

  it.each([
    ['en', 'Kept games', 'This device keeps 2 games now.', 'See how you play'],
    ['fy', 'Bewarre spultsjes', 'Dit apparaat bewarret no 2 spultsjes.', 'Sjoch hoe’t do spilest'],
  ] as const)('has the kept games in %s', (language, title, count, link) => {
    setLanguage(language)
    for (const game of exampleGames({ level: 'medium', character: 'builder' }, 2)) recordGame(game)
    render(<SettingsPage />)
    const card = within(screen.getByRole('region', { name: title }))
    expect(card.getByText(count)).toBeVisible()
    expect(card.getByRole('link', { name: link })).toHaveAttribute('href', '/statistieken')
    expect(dutchLeaks(language)).toEqual([])
    clearRecordedGames()
  })

  it('leaves out the app where there is nothing to install or to say', () => {
    render(<SettingsPage />)
    expect(screen.queryByRole('region', { name: 'De app' })).not.toBeInTheDocument()
  })

  it.each([
    ['en', 'Settings', 'Appearance', 'Language', 'How does the game work?'],
    ['fy', 'Ynstellingen', 'Uterlik', 'Taal', 'Hoe wurket it spul?'],
  ] as const)('is in %s, with no Dutch left', (language, title, looks, languageGroup, info) => {
    setLanguage(language)
    render(<SettingsPage />)
    expect(screen.getByRole('heading', { level: 2, name: title })).toBeVisible()
    expect(screen.getByRole('region', { name: looks })).toBeVisible()
    expect(screen.getByRole('group', { name: languageGroup })).toBeVisible()
    expect(screen.getByRole('link', { name: info })).toHaveAttribute('href', '/info')
    expect(dutchLeaks(language)).toEqual([])
  })
})
