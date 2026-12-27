import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import type { LanguageId } from '../i18n/language.ts'
import { WorldCard } from './WorldCard.tsx'
import type { CardInfo } from './WorldCard.tsx'
import type { CountryState } from './view.ts'

const FIELD = { width: 7, height: 7, winLength: 5 }

/** France, held by France or by another bot country that took it. */
function stateOf(holder: CountryState['holder'], code = 'FRA'): CountryState {
  return { code, level: 'medium', character: 'wild', holder, open: true, blocked: null }
}

function card(
  state: CountryState,
  info: CardInfo,
  advice?: { level: 'easy' | 'medium'; count: number },
) {
  return render(
    <WorldCard
      code={state.code}
      state={state}
      info={info}
      field={FIELD}
      onClose={vi.fn()}
      onAttack={vi.fn()}
      onStart={vi.fn()}
      advice={advice}
    />,
  )
}

const ATTACK: CardInfo = { kind: 'attack', borders: ['BEL'] }

describe('the shapes on the card of a bot country', () => {
  afterEach(() => {
    setLanguage('nl')
  })

  it.each<[LanguageId, string[]]>([
    ['nl', ['Speelt met: hart', 'Of met: fort', 'Speel jij hart? Dan speelt dit land met fort.']],
    [
      'en',
      [
        'Plays with: heart',
        'Or with: fort',
        'Are you playing heart? Then this country plays with fort.',
      ],
    ],
    ['fy', ['Spilet mei: hert', 'Of mei: fort', 'Spylsto hert? Dan spilet dit lân mei fort.']],
  ])(
    'shows both shapes of France, named, and when the second is played, in %s',
    (language, texts) => {
      setLanguage(language)
      card(stateOf({ kind: 'bot', country: 'FRA' }), ATTACK)
      for (const text of texts) expect(screen.getByText(text)).toBeTruthy()
      expect(dutchLeaks(language)).toEqual([])
    },
  )

  it('draws the shapes for the eye only: the words say them', () => {
    const { container } = card(stateOf({ kind: 'bot', country: 'FRA' }), ATTACK)
    const drawn = container.querySelectorAll('.world-card-shape svg')
    expect(drawn).toHaveLength(2)
    for (const svg of drawn) expect(svg.getAttribute('aria-hidden')).toBe('true')
  })

  it('shows the shapes of the bot country that holds a country it took', () => {
    // Luxembourg taken by France plays as France: heart and fort, not Luxembourg's own (fort).
    card(stateOf({ kind: 'bot', country: 'FRA' }, 'LUX'), ATTACK)
    expect(screen.getByText('Speelt met: hart')).toBeTruthy()
    expect(screen.queryByText('Speelt met: fort')).toBeNull()
  })

  it('shows no shapes on a country of yours or of another player, nor when choosing where to begin', () => {
    const own = card(stateOf({ kind: 'me' }), { kind: 'own' })
    expect(own.container.querySelector('.world-card-shapes')).toBeNull()
    own.unmount()
    const held = card(
      stateOf({ kind: 'player', id: '2', shape: 'heart', name: 'Bas', away: false }),
      { kind: 'held', by: 'Bas' },
    )
    expect(held.container.querySelector('.world-card-shapes')).toBeNull()
    held.unmount()
    const start = card(stateOf({ kind: 'bot', country: 'FRA' }), {
      kind: 'start',
      difficulty: 'medium',
      neighbours: ['BEL'],
      easy: 1,
    })
    expect(start.container.querySelector('.world-card-shapes')).toBeNull()
  })
})

describe('the advice on a card', () => {
  afterEach(() => {
    setLanguage('nl')
  })

  it.each<[LanguageId, 'easy' | 'medium', number, string]>([
    ['nl', 'easy', 3, 'Ons advies. Dat win je zeker. Het opent 3 landen erna.'],
    [
      'nl',
      'medium',
      1,
      'Ons advies. Een gelijkspel is waarschijnlijk, winnen kan. Het opent 1 land erna.',
    ],
    ['nl', 'easy', 0, 'Ons advies. Dat win je zeker.'],
    ['en', 'easy', 3, 'Our advice. You are sure to win this one. It opens 3 countries after it.'],
    [
      'en',
      'medium',
      1,
      'Our advice. A draw is likely, but you can win. It opens 1 country after it.',
    ],
    ['en', 'medium', 0, 'Our advice. A draw is likely, but you can win.'],
    ['fy', 'easy', 3, 'Us advys. Dat winst grif. It iepenet 3 lannen dernei.'],
    [
      'fy',
      'medium',
      1,
      'Us advys. In lykspul is wierskynlik; in oerwinning is mooglik. It iepenet 1 lân dernei.',
    ],
    ['fy', 'easy', 0, 'Us advys. Dat winst grif.'],
  ])('says in %s what a %s advice with %i countries opened is', (id, level, count, text) => {
    setLanguage(id)
    card(stateOf({ kind: 'bot', country: 'FRA' }), ATTACK, { level, count })
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(dutchLeaks(id)).toEqual([])
  })

  it('has no block without advice, and none on a card without a button to attack', () => {
    card(stateOf({ kind: 'bot', country: 'FRA' }), ATTACK)
    expect(screen.queryByText(/Ons advies/)).toBeNull()
  })

  it('does not say a percentage', () => {
    card(stateOf({ kind: 'bot', country: 'FRA' }), ATTACK, { level: 'easy', count: 2 })
    expect(screen.getByText(/Ons advies/).textContent).not.toMatch(/%/)
  })
})
