import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { analyseGame } from '../../shared/game/index.ts'
import type { GameConfig, Move } from '../../shared/game/index.ts'
import type { LanguageId } from '../i18n/language.ts'
import { setLanguage, textFor } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import type { KeptPlayer } from '../play/players.ts'
import type { Analyser } from './analyse.ts'
import { Replay } from './Replay.tsx'

/**
 * Anna against France on 7 × 7, five in a row, each side with a helper: Germany plays with Anna,
 * Poland with France. The cross's marks along the top win; its second and fourth are Germany's.
 */
const TEAM: GameConfig = {
  width: 7,
  height: 7,
  winLength: 5,
  players: ['cross', 'circle'],
  helpers: ['cross', 'circle'],
}
const MOVES: Move[] = [0, 1, 2, 3, 4].flatMap((x) => {
  const helper = x % 2 === 1 ? { helper: true as const } : {}
  return [
    { player: 'cross', x, y: 0, ...helper },
    ...(x < 4 ? [{ player: 'circle', x, y: 6, ...helper }] : []),
  ]
})
const PLAYERS: KeptPlayer[] = [
  { id: 'cross', name: 'Anna', helper: { country: 'DEU', ai: hard() } },
  {
    id: 'circle',
    ai: { level: 'medium', character: 'wild' },
    country: 'FRA',
    helper: { country: 'POL', ai: hard() },
  },
]

function hard() {
  return { level: 'hard', character: 'defender' } as const
}

const analyse: Analyser = (config, moves) => Promise.resolve(analyseGame(config, moves))

const slider = () => screen.getByRole('slider')
const status = () => screen.getByRole('status')
const ready = () =>
  screen.findByRole('navigation', { name: /Beoordeelde zetten|Judged moves|Beoardiele/ })

afterEach(() => {
  setLanguage('nl')
})

describe.each(['nl', 'en', 'fy'] satisfies LanguageId[])(
  'the replay of a battle with squires in %s',
  (language) => {
    const t = () => textFor(language)
    const germany = () => t()('world.country.DEU')
    const france = () => t()('world.country.FRA')
    const poland = () => t()('world.country.POL')
    const said = (step: number, name: string, shape: 'cross' | 'circle', y: number, x: number) =>
      t()('replay.moveBy', {
        step,
        name,
        shape: t()(`shape.${shape}`),
        row: y,
        column: x,
      })

    it('shows the two sides, each a group named after its leader and its helper', () => {
      setLanguage(language)
      render(<Replay config={TEAM} moves={MOVES} players={PLAYERS} />)
      const mine = screen.getByRole('group', {
        name: t()('world.battle.side', { leader: 'Anna', helper: germany() }),
      })
      const theirs = screen.getByRole('group', {
        name: t()('world.battle.side', { leader: france(), helper: poland() }),
      })
      expect(within(mine).getByText(t()('world.battle.squire'))).toBeVisible()
      // The side that begins is marked, until a move says otherwise.
      expect(mine).toHaveAttribute('aria-current', 'true')
      expect(theirs).not.toHaveAttribute('aria-current')
      expect(dutchLeaks(language)).toEqual([])
    })

    it('says who made each move, in words and in the mark', async () => {
      setLanguage(language)
      const user = userEvent.setup()
      render(<Replay config={TEAM} moves={MOVES} players={PLAYERS} />)
      const forward = screen.getByRole('button', { name: t()('replay.forward') })

      await user.click(forward)
      expect(status()).toHaveTextContent(said(1, 'Anna', 'cross', 1, 1))
      await user.click(forward)
      expect(status()).toHaveTextContent(said(2, france(), 'circle', 7, 1))
      await user.click(forward)
      expect(status()).toHaveTextContent(said(3, germany(), 'cross', 1, 2))
      // The helper's picture is dotted, here and on the field, and the cell says whose it is.
      expect(status().querySelector('svg')).toHaveAttribute('data-helper')
      const cell = screen.getByRole('button', {
        name: t()('board.cellSquire', {
          row: 1,
          column: 2,
          content: t()('shape.cross'),
          name: germany(),
          leader: 'Anna',
        }),
      })
      expect(cell).toHaveAttribute('data-helper')
      expect(cell).toHaveAttribute('data-last')
      await user.click(forward)
      expect(status()).toHaveTextContent(said(4, poland(), 'circle', 7, 2))
      expect(dutchLeaks(language)).toEqual([])
    })

    it('says the last move above the result', async () => {
      setLanguage(language)
      render(<Replay config={TEAM} moves={MOVES} players={PLAYERS} />)
      await userEvent.setup().click(screen.getByRole('button', { name: t()('replay.last') }))
      expect(status()).toHaveTextContent(said(9, 'Anna', 'cross', 1, 5))
      expect(status()).toHaveTextContent(
        t()('status.won', {
          name: t()('player.withShape', { name: 'Anna', shape: t()('shape.cross') }),
        }),
      )
      expect(dutchLeaks(language)).toEqual([])
    })

    it('names a person who typed no name by the shape alone in a move', async () => {
      setLanguage(language)
      const nameless = [{ id: 'cross', helper: PLAYERS[0]?.helper }, ...PLAYERS.slice(1)]
      render(<Replay config={TEAM} moves={MOVES} players={nameless} />)
      await userEvent.setup().click(screen.getByRole('button', { name: t()('replay.forward') }))
      expect(status()).toHaveTextContent(
        t()('replay.moveShape', { step: 1, shape: t()('shape.cross'), row: 1, column: 1 }),
      )
      expect(dutchLeaks(language)).toEqual([])
    })

    it('counts the leader’s moves in the summary, and says the helper’s are left out', async () => {
      setLanguage(language)
      render(<Replay config={TEAM} moves={MOVES} players={PLAYERS} analyse={analyse} />)
      await ready()
      const summary = screen.getByRole('heading', { name: t()('summary.title') }).parentElement
      const blocks = within(summary ?? document.body).getAllByRole('article')
      expect(blocks).toHaveLength(2)
      const [mine, theirs] = blocks as [HTMLElement, HTMLElement]
      // Three of Anna's five marks and two of France's four are the leader's.
      expect(mine).toHaveTextContent(
        t()('summary.player', {
          name: t()('player.withShape', { name: 'Anna', shape: t()('shape.cross') }),
          count: 3,
        }),
      )
      expect(mine).toHaveTextContent(t()('summary.helperLeftOut', { name: germany() }))
      expect(theirs).toHaveTextContent(t()('summary.helperLeftOut', { name: poland() }))
      expect(dutchLeaks(language)).toEqual([])
    })
  },
)

describe('the ranks of a battle with squires', () => {
  const plain: GameConfig = { width: 3, height: 3, winLength: 3, players: ['cross', 'circle'] }
  const team: GameConfig = { ...plain, helpers: ['cross', 'circle'] }
  // The example of docs/plan.md, with its blunders, its mistake and its fork.
  const cells = [0, 1, 2, 7, 4, 8, 6]
  const moves = (helped: boolean): Move[] =>
    cells.map((index, number) => ({
      player: number % 2 === 0 ? 'cross' : 'circle',
      x: index % 3,
      y: Math.floor(index / 3),
      ...(helped && Math.floor(number / 2) % 2 === 1 ? { helper: true as const } : {}),
    }))
  const ranks = () =>
    within(screen.getByRole('navigation', { name: 'Beoordeelde zetten' }))
      .getAllByRole('button')
      .map((button) => `${button.textContent}:${button.getAttribute('aria-label') ?? ''}`)
      .map((text) => text.replace(/: (?:Kruis|Cirkel|Duitsland|Polen), /, ': '))

  it('are those of the same moves without helpers, each beside who made the move', async () => {
    const alone = render(<Replay config={plain} moves={moves(false)} analyse={analyse} />)
    await ready()
    const expected = ranks()
    alone.unmount()

    const players: KeptPlayer[] = [
      { id: 'cross', helper: { country: 'DEU', ai: hard() } },
      { id: 'circle', helper: { country: 'POL', ai: hard() } },
    ]
    render(<Replay config={team} moves={moves(true)} players={players} analyse={analyse} />)
    await ready()
    expect(ranks()).toEqual(expected)
    // Move 3 is a mistake of the cross's helper: the line under the slider names Germany.
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /^Zet 3: Duitsland, / }))
    expect(slider()).toHaveValue('3')
    expect(document.querySelector('[aria-live="polite"]')).toHaveTextContent(/^.+Duitsland · /)
  })

  it('leaves no line in the summary for a side whose helper made no move', async () => {
    render(<Replay config={team} moves={moves(true).slice(0, 2)} analyse={analyse} />)
    await screen.findByRole('heading', { name: 'Samenvatting' })
    expect(screen.queryByText(/telt hier niet mee/)).toBeNull()
  })
})
