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
      'Bom en gum',
      'Samen spelen',
      'Tegen een bot',
      'Wereld',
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
    expect(link('Bom en gum', 'Naar de start')).toHaveAttribute('href', '/')
    expect(link('Samen spelen', 'Samen op één scherm')).toHaveAttribute('href', '/samen')
    expect(link('Samen spelen', 'Naar de start')).toHaveAttribute('href', '/')
    expect(link('Tegen een bot', 'Tegen een bot')).toHaveAttribute('href', '/bot')
    expect(link('Wereld', 'Tegen een bot')).toHaveAttribute('href', '/bot')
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
      .click(section('Tegen een bot').getByRole('link', { name: 'Tegen een bot' }))
    expect(window.location.pathname).toBe('/bot')
  })

  it('says that a world is Europe and North Africa, Asia or both', () => {
    render(<InfoPage />)
    expect(
      section('Wereld').getByText(
        /verover Europa en Noord-Afrika, Azië of allebei samen \(Eurazië\), land voor land/,
      ),
    ).toBeVisible()
  })

  it.each([
    [
      'en',
      'World',
      /conquer Europe and North Africa, Asia, or both together \(Eurasia\), country by country/,
    ],
    [
      'fy',
      'Wrâld',
      /ferover Europa en Noard-Afrika, Aazje of beide tegearre \(Euraazje\), lân foar lân/,
    ],
  ] as const)('says so in %s too', (language, title, text) => {
    setLanguage(language)
    render(<InfoPage />)
    expect(section(title).getByText(text)).toBeVisible()
  })

  it('has what the settings page had as Over: the family, the version, the fonts and the code, and the map', () => {
    render(<InfoPage />)
    const about = section('Over')
    expect(about.getByText('Gemaakt door en voor de familie.')).toBeVisible()
    expect(about.getByText('Versie dev')).toBeVisible()
    expect(about.getByText(/Patrick Hand en Fredoka/)).toBeVisible()
    expect(about.getByText('De kaart is gemaakt met Natural Earth.')).toBeVisible()
    expect(about.getByRole('link', { name: 'De code op GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/VincentSmedinga/tic-tac-toe-ultra',
    )
  })

  it.each([
    ['en', 'Info', 'How to play', 'Against a bot', 'Settings', 'About'],
    ['fy', 'Ynfo', 'Sa spilest it', 'Tsjin in bot', 'Ynstellingen', 'Oer'],
  ] as const)(
    'is in %s, with no Dutch left',
    (language, title, play, computer, settings, about) => {
      setLanguage(language)
      render(<InfoPage />)
      expect(screen.getByRole('heading', { level: 2, name: title })).toBeVisible()
      expect(screen.getByRole('region', { name: play })).toBeVisible()
      expect(section(computer).getByRole('link', { name: computer })).toHaveAttribute(
        'href',
        '/bot',
      )
      expect(screen.getByRole('link', { name: settings })).toHaveAttribute('href', '/instellingen')
      expect(screen.getByRole('region', { name: about })).toBeVisible()
      expect(screen.getAllByRole('region')).toHaveLength(11)
      expect(dutchLeaks(language)).toEqual([])
    },
  )
})
