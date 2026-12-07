import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { dutchLeaks } from '../i18n/testing.ts'
import { resetLanguage, setLanguage } from '../i18n/store.ts'
import { InfoPage } from './InfoPage.tsx'

beforeEach(() => {
  window.history.pushState(null, '', '/info')
})

afterEach(() => {
  resetLanguage()
})

const section = (name: string) => within(screen.getByRole('region', { name }))

describe('InfoPage', () => {
  it('has a title and a section for each subject, in this order', () => {
    render(<InfoPage />)
    expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
      'Info',
      'Wat is het?',
      'Zo speel je',
      'Grotere velden en meer spelers',
      'Samen spelen',
      'Tegen de computer',
      'Gespeelde spellen en statistieken',
      'Volledig scherm',
      'Uiterlijk en taal',
      'Over',
    ])
  })

  it('links each subject to where it is done', () => {
    render(<InfoPage />)
    const link = (region: string, name: string) => section(region).getByRole('link', { name })
    expect(link('Zo speel je', 'Naar de start')).toHaveAttribute('href', '/')
    expect(link('Grotere velden en meer spelers', 'Naar de start')).toHaveAttribute('href', '/')
    expect(link('Samen spelen', 'Samen op één scherm')).toHaveAttribute('href', '/samen')
    expect(link('Samen spelen', 'Naar de start')).toHaveAttribute('href', '/')
    expect(link('Tegen de computer', 'Tegen de computer')).toHaveAttribute('href', '/computer')
    expect(link('Gespeelde spellen en statistieken', 'Gespeelde spellen')).toHaveAttribute(
      'href',
      '/spellen',
    )
    expect(link('Gespeelde spellen en statistieken', 'Statistieken')).toHaveAttribute(
      'href',
      '/statistieken',
    )
    expect(link('Uiterlijk en taal', 'Instellingen')).toHaveAttribute('href', '/instellingen')
  })

  it('goes there without loading the page again', async () => {
    render(<InfoPage />)
    await userEvent
      .setup()
      .click(section('Tegen de computer').getByRole('link', { name: 'Tegen de computer' }))
    expect(window.location.pathname).toBe('/computer')
  })

  it('has what the settings page had as Over: the family, the version, the fonts and the code', () => {
    render(<InfoPage />)
    const about = section('Over')
    expect(about.getByText('Gemaakt door en voor de familie.')).toBeVisible()
    expect(about.getByText('Versie dev')).toBeVisible()
    expect(about.getByText(/Patrick Hand en Fredoka/)).toBeVisible()
    expect(about.getByRole('link', { name: 'De code op GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/VincentSmedinga/tic-tac-toe-ultra',
    )
  })

  it.each([
    ['en', 'Info', 'How to play', 'Against the computer', 'Settings', 'About'],
    ['fy', 'Ynfo', 'Sa spilest it', 'Tsjin de kompjûter', 'Ynstellingen', 'Oer'],
  ] as const)(
    'is in %s, with no Dutch left',
    (language, title, play, computer, settings, about) => {
      setLanguage(language)
      render(<InfoPage />)
      expect(screen.getByRole('heading', { level: 2, name: title })).toBeVisible()
      expect(screen.getByRole('region', { name: play })).toBeVisible()
      expect(section(computer).getByRole('link', { name: computer })).toHaveAttribute(
        'href',
        '/computer',
      )
      expect(screen.getByRole('link', { name: settings })).toHaveAttribute('href', '/instellingen')
      expect(screen.getByRole('region', { name: about })).toBeVisible()
      expect(screen.getAllByRole('region')).toHaveLength(9)
      expect(dutchLeaks(language)).toEqual([])
    },
  )
})
