import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyMove, createGame } from '../../shared/game/index.ts'
import type { GameState, Move } from '../../shared/game/index.ts'
import { roomConfig } from '../../shared/room.ts'
import { applyLook, LOOKS } from '../appearance/look.ts'
import { applyScheme } from '../appearance/scheme.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import { SHAPES } from '../shapes/shapes.ts'
import { LocalPlay } from './LocalPlay.tsx'
import { PlayerTools } from './PlayerTools.tsx'
import css from './PlayerTools.css?raw'

const FIELD = { width: 7, height: 7, winLength: 5 }

/** A game with tools of this many players, after these moves. */
function gameOf(count: number, moves: Move[] = []): GameState {
  const ids = SHAPES.slice(0, count).map(({ id }) => id)
  return moves.reduce(
    (game, move) => {
      const result = applyMove(game, move)
      if (!result.ok) throw new Error(result.error)
      return result.state
    },
    createGame(roomConfig(0, ids, { ...FIELD, width: 15, height: 15 }, true)),
  )
}

const playersOf = (game: GameState) => game.config.players.map((id) => ({ id, name: id }))

function show(game: GameState) {
  return render(<PlayerTools game={game} players={playersOf(game)} />)
}

/** What a screen reader hears of the tools in a card. */
const toolsOf = (card: HTMLElement) =>
  within(card)
    .getAllByRole('img')
    .map((slot) => slot.getAttribute('aria-label'))

const cards = (name = 'Spelers') =>
  within(screen.getByRole('list', { name })).getAllByRole('listitem')

afterEach(() => {
  setLanguage('nl')
})

describe('PlayerTools', () => {
  it.each([2, 3, 4])('gives %i players a card each in columns, and no card apart', (count) => {
    show(gameOf(count))
    expect(cards()).toHaveLength(count)
    expect(screen.getByRole('list', { name: 'Spelers' })).toHaveAttribute('data-size', 'columns')
    expect(screen.queryByRole('list', { name: 'Aan de beurt' })).toBeNull()
  })

  it.each([5, 8, 9, 12])('gives %i players a strip and a card for who is to play', (count) => {
    const game = gameOf(count)
    show(game)
    expect(cards()).toHaveLength(count)
    expect(screen.getByRole('list', { name: 'Spelers' })).toHaveAttribute('data-size', 'small')
    const [turn] = cards('Aan de beurt')
    expect(turn).toHaveTextContent(game.config.players[0] ?? '')
    expect(turn).toHaveAttribute('aria-current', 'true')
  })

  it('says per player which tools they still have, also that one is used', () => {
    // The cross places a mark, the circle erases it, the cross places one and the circle bombs it.
    show(
      gameOf(2, [
        { player: 'cross', x: 0, y: 0 },
        { player: 'circle', x: 0, y: 0, kind: 'erase' },
        { player: 'cross', x: 3, y: 3 },
        { player: 'circle', x: 3, y: 3, kind: 'bomb' },
      ]),
    )
    const [cross, circle] = cards()
    if (!cross || !circle) throw new Error('two cards')
    expect(toolsOf(cross)).toEqual(['Gum', 'Bom'])
    expect(toolsOf(circle)).toEqual(['Gum, al gebruikt', 'Bom, al gebruikt'])
    expect(circle.querySelectorAll('.tool-strike')).toHaveLength(2)
    expect(cross.querySelector('.tool-strike')).toBeNull()
  })

  it('marks who is to play, and keeps the card of a strip in its place once the game is over', () => {
    const open = gameOf(5)
    const over: GameState = { ...open, status: { kind: 'draw' } }
    const { container } = show(over)
    expect(container.querySelector('[aria-current]')).toBeNull()
    const idle = container.querySelector('[data-size="turn"]')
    expect(idle).toHaveAttribute('data-idle')
    expect(css).toMatch(/\.tool-cards\[data-idle\]\s*\{\s*visibility: hidden;/)
  })

  it.each([
    ['en', 'Players', 'To play', ['Eraser', 'Bomb, already used']],
    ['fy', 'Spilers', 'Oan de beurt', ['Gom', 'Bom, al brûkt']],
  ] as const)('speaks %s in every look, light and dark', (language, list, turn, tools) => {
    setLanguage(language)
    const moves: Move[] = [
      { player: 'cross', x: 0, y: 0 },
      { player: 'circle', x: 1, y: 1 },
      { player: 'square', x: 2, y: 2 },
      { player: 'diamond', x: 3, y: 3 },
      { player: 'star', x: 4, y: 4 },
      { player: 'cross', x: 4, y: 4, kind: 'bomb' },
    ]
    for (const look of LOOKS) {
      for (const scheme of ['light', 'dark'] as const) {
        applyLook(look.id)
        applyScheme(scheme)
        const view = show(gameOf(5, moves))
        const [first] = cards(list)
        expect(first && toolsOf(first)).toEqual(tools)
        expect(cards(turn)).toHaveLength(1)
        expect(dutchLeaks(language)).toEqual([])
        view.unmount()
      }
    }
  })
})

describe('a game on one screen', () => {
  const play = async (cells: readonly [number, number][]) => {
    const user = userEvent.setup()
    for (const [row, column] of cells) {
      await user.click(
        screen.getByRole('button', {
          name: new RegExp(`^Rij ${row.toString()}, kolom ${column.toString()}:`),
        }),
      )
    }
  }

  it('shows the cards only with tools, and gives everybody both again after a rematch', async () => {
    const props = { shapes: ['cross', 'circle'] as const, field: FIELD, onChooseAgain: vi.fn() }
    const without = render(<LocalPlay {...props} />)
    expect(screen.queryByRole('list', { name: 'Spelers' })).toBeNull()
    without.unmount()

    render(<LocalPlay {...props} tools />)
    expect(cards()).toHaveLength(2)
    // Five in a row on the first line for the cross.
    await play(
      [1, 2, 3, 4].flatMap(
        (column) =>
          [
            [1, column],
            [2, column],
          ] as [number, number][],
      ),
    )
    await play([[1, 5]])
    await userEvent.setup().click(screen.getByRole('button', { name: 'Nog een keer' }))
    expect(cards()).toHaveLength(2)
    // The circle starts the new round: its tools are buttons again, the cross's are shown.
    const [cross, circle] = cards()
    if (!cross || !circle) throw new Error('two cards')
    expect(toolsOf(cross)).toEqual(['Gum', 'Bom'])
    expect(
      within(circle)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Gum gebruiken', 'Bom gebruiken'])
  })
})
