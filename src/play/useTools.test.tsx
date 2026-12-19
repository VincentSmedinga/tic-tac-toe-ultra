import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Move } from '../../shared/game/index.ts'
import type { StateMessage } from '../../shared/protocol.ts'
import { roomConfig } from '../../shared/room.ts'
import { applyLook, LOOKS } from '../appearance/look.ts'
import { applyScheme } from '../appearance/scheme.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import { OnlineGame } from '../online/OnlineGame.tsx'
import type { StartedState } from '../online/started.ts'
import { LocalPlay } from './LocalPlay.tsx'

const FIELD = { width: 7, height: 7, winLength: 5 }
const SHAPES = ['cross', 'circle'] as const

afterEach(() => {
  setLanguage('nl')
})

const local = () => {
  render(<LocalPlay shapes={SHAPES} field={FIELD} tools onChooseAgain={vi.fn()} />)
  return userEvent.setup()
}

const cell = (row: number, column: number) =>
  screen.getByRole('button', {
    name: new RegExp(`^Rij ${row.toString()}, kolom ${column.toString()}:`),
  })
const button = (name: string) => screen.getByRole('button', { name })
const status = () => {
  const [line] = screen.getAllByRole('status')
  if (!line) throw new Error('no status')
  return line
}
const marks = () =>
  [...document.querySelectorAll('.cell[data-tool-mark]')].map((element) => [
    Number(element.getAttribute('data-index')),
    element.getAttribute('data-tool-mark'),
  ])
const index = (row: number, column: number) => (row - 1) * FIELD.width + column - 1

describe('the eraser and the bomb on one screen', () => {
  it('are buttons only in the card of who is to move, dashed with nothing to aim at', () => {
    local()
    expect(button('Gum gebruiken')).toHaveAttribute('aria-pressed', 'false')
    expect(button('Gum gebruiken')).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getAllByRole('button', { name: /gebruiken$/ })).toHaveLength(2)
  })

  it('keeps the eraser dashed while there is only your own pawn, but not the bomb', async () => {
    const user = local()
    await user.click(cell(1, 1))
    await user.click(cell(2, 2))
    // The cross is to move, with a pawn of each side on the field.
    expect(button('Gum gebruiken')).toHaveAttribute('aria-disabled', 'false')
    await user.click(button('Gum gebruiken'))
    expect(status()).toHaveTextContent('Welke pion gum je uit?')
    expect(marks()).toEqual([[index(2, 2), 'ring']])
  })

  it('removes nothing without the confirm button, and aims again at another pawn', async () => {
    const user = local()
    for (const [row, column] of [
      [1, 1],
      [2, 2],
      [1, 3],
      [2, 4],
    ] as const) {
      await user.click(cell(row, column))
    }
    await user.click(button('Gum gebruiken'))
    expect(button('Gum gebruiken')).toHaveAttribute('aria-pressed', 'true')
    const confirm = button('Gum uit')
    expect(confirm).toHaveAttribute('aria-disabled', 'true')
    await user.click(confirm)
    // Your own pawn and an empty cell do nothing with the eraser.
    await user.click(cell(1, 1))
    await user.click(cell(5, 5))
    expect(status()).toHaveTextContent('Welke pion gum je uit?')

    await user.click(cell(2, 2))
    await user.click(cell(2, 2))
    expect(status()).toHaveTextContent('De pion van Cirkel gaat weg')
    expect(cell(2, 2)).toHaveAccessibleName('Rij 2, kolom 2: cirkel, gaat weg')
    await user.click(cell(2, 4))
    expect(cell(2, 2)).toHaveAccessibleName('Rij 2, kolom 2: cirkel')
    expect(marks()).toEqual([[index(2, 4), 'blast']])

    await user.click(confirm)
    expect(cell(2, 4)).toHaveAccessibleName('Rij 2, kolom 4: leeg, net weg: cirkel')
    expect(cell(2, 2)).toHaveAccessibleName('Rij 2, kolom 2: cirkel')
    expect(status()).toHaveTextContent('Na de gum: Cirkel is aan de beurt')
    expect(status()).toHaveTextContent('Kruis gumde uit: cirkel, rij 2, kolom 4.')
  })

  it('marks the cells the bomb reaches, counts the pawns and names all that went', async () => {
    const user = local()
    for (const [row, column] of [
      [1, 1],
      [1, 2],
      [2, 1],
      [5, 5],
    ] as const) {
      await user.click(cell(row, column))
    }
    await user.click(button('Bom gebruiken'))
    expect(status()).toHaveTextContent('Waar valt de bom?')
    await user.click(cell(1, 1))
    // A corner: the cells off the field are not marked, the empty ones on it are.
    expect(marks()).toEqual([
      [index(1, 1), 'target'],
      [index(1, 2), 'blast'],
      [index(2, 1), 'blast'],
    ])
    expect(status()).toHaveTextContent('3 pionnen gaan weg, 2 van jou')
    await user.click(button('Laat vallen'))
    for (const [row, column] of [
      [1, 1],
      [1, 2],
      [2, 1],
    ] as const) {
      expect(cell(row, column)).toHaveAccessibleName(/: leeg, net weg: (kruis|cirkel)$/)
    }
    expect(status()).toHaveTextContent(
      'Kruis liet de bom vallen op rij 1, kolom 1. Weg: kruis, rij 1, kolom 1; cirkel, rij 1, kolom 2; kruis, rij 2, kolom 1.',
    )
  })

  it.each([
    ['Toch niet', () => button('Toch niet')],
    ['the tool again', () => button('Bom gebruiken')],
  ])('puts the tool down with %s', async (_name, find) => {
    const user = local()
    await user.click(cell(1, 1))
    await user.click(cell(2, 2))
    await user.click(button('Bom gebruiken'))
    await user.click(cell(1, 1))
    await user.click(find())
    expect(button('Bom gebruiken')).toHaveAttribute('aria-pressed', 'false')
    expect(marks()).toEqual([])
    expect(screen.queryByRole('button', { name: 'Toch niet' })).toBeNull()
  })

  it('works from the keyboard, and Escape puts the tool down before it closes full screen', async () => {
    const user = local()
    await user.click(cell(1, 1))
    await user.click(cell(1, 2))
    await user.click(button('Volledig scherm'))
    act(() => {
      button('Gum gebruiken').focus()
    })
    await user.keyboard('{Enter}')
    // The focus is on the board; the arrows aim, Enter marks, Tab reaches the buttons.
    expect(document.activeElement).toBe(cell(1, 2))
    await user.keyboard('{Enter}')
    await user.tab()
    expect(document.activeElement).toBe(button('Toch niet'))
    await user.keyboard('{Escape}')
    expect(button('Gum gebruiken')).toHaveAttribute('aria-pressed', 'false')
    expect(document.querySelector('.game')).toHaveAttribute('data-play-mode')
    expect(document.activeElement).toBe(cell(1, 2))
    await user.keyboard('{Escape}')
    await vi.waitFor(() => {
      expect(document.querySelector('.game')).not.toHaveAttribute('data-play-mode')
    })
  })

  it('keeps the play mode when Escape ends the real full screen with a tool held', async () => {
    const user = local()
    await user.click(cell(1, 1))
    await user.click(cell(1, 2))
    await user.click(button('Volledig scherm'))
    await user.click(button('Bom gebruiken'))
    // What a browser does with Escape there: no key, only the end of the full screen.
    act(() => {
      document
        .querySelector('.game')
        ?.dispatchEvent(new Event('fullscreenchange', { bubbles: true }))
    })
    expect(button('Bom gebruiken')).toHaveAttribute('aria-pressed', 'false')
    expect(document.querySelector('.game')).toHaveAttribute('data-play-mode')
  })

  it('plays the tool move of a bot, and says what went', async () => {
    // A bot's answer is played as it is, kind and all.
    const moves = [
      { x: 6, y: 6 },
      { x: 0, y: 0, kind: 'erase' as const },
    ]
    const think = vi.fn(() => Promise.resolve(moves.shift() ?? null))
    render(
      <LocalPlay
        shapes={SHAPES}
        field={FIELD}
        tools
        bots={{
          players: [
            {
              shape: 'circle',
              bot: { level: 'medium', character: 'balanced' },
              name: 'Bot',
              label: 'Bot',
            },
          ],
          think,
          pause: () => 0,
        }}
        onChooseAgain={vi.fn()}
      />,
    )
    const user = userEvent.setup()
    await user.click(cell(1, 1))
    await vi.waitFor(() => {
      expect(cell(7, 7)).toHaveAccessibleName(/cirkel$/)
    })
    await user.click(cell(3, 3))
    await vi.waitFor(() => {
      expect(status()).toHaveTextContent('Na de gum: jij bent aan de beurt')
    })
    expect(cell(1, 1)).toHaveAccessibleName(/leeg, net weg: kruis$/)
    expect(status()).toHaveTextContent('Bot gumde uit: kruis van jou, rij 1, kolom 1.')
  })

  it.each([
    ['nl', 'Bom gebruiken', 'Laat vallen', 'Jij liet de bom vallen op rij 1, kolom 1.'],
    ['fy', 'Bom brûke', 'Lit falle', 'Do lietst de bom falle op rige 1, kolom 1.'],
  ] as const)(
    'tells you what you did yourself against a bot, in %s',
    async (language, use, drop, said) => {
      setLanguage(language)
      // The bot answers once; after the bomb it is left thinking, so your turn stays said.
      const think = vi
        .fn()
        .mockResolvedValueOnce({ x: 6, y: 6 })
        .mockReturnValue(new Promise(() => undefined))
      render(
        <LocalPlay
          shapes={SHAPES}
          field={FIELD}
          tools
          bots={{
            players: [
              {
                shape: 'circle',
                bot: { level: 'medium', character: 'balanced' },
                name: 'Bot',
                label: 'Bot',
              },
            ],
            think,
            pause: () => 0,
          }}
          onChooseAgain={vi.fn()}
        />,
      )
      const user = userEvent.setup()
      const at = (place: number) => {
        const found = document.querySelector<HTMLElement>(`.cell[data-index="${place.toString()}"]`)
        if (!found) throw new Error('no cell')
        return found
      }
      await user.click(at(0))
      await vi.waitFor(() => {
        expect(at(48).querySelector('svg')).not.toBeNull()
      })
      await user.click(button(use))
      await user.click(at(0))
      await user.click(button(drop))
      expect(status()).toHaveTextContent(said)
    },
  )

  it.each([
    ['en', 'Use the bomb', 'Never mind', 'Drop it', '2 pieces go, 1 of yours', 'After the bomb:'],
    [
      'fy',
      'Bom brûke',
      'Doch mar net',
      'Lit falle',
      '2 pionnen geane fuort, 1 fan dy',
      'Nei de bom:',
    ],
  ] as const)('has its words in %s', async (language, use, cancel, drop, aimed, after) => {
    setLanguage(language)
    const user = local()
    // By place, since the words of the cells are the language's.
    const at = (place: number) => {
      const found = document.querySelector<HTMLElement>(`.cell[data-index="${place.toString()}"]`)
      if (!found) throw new Error('no cell')
      return found
    }
    await user.click(at(0))
    await user.click(at(1))
    await user.click(button(use))
    await user.click(at(0))
    expect(button(cancel)).toBeVisible()
    expect(status()).toHaveTextContent(aimed)
    expect(dutchLeaks(language)).toEqual([])
    await user.click(button(drop))
    expect(status()).toHaveTextContent(after)
    expect(dutchLeaks(language)).toEqual([])
  })

  it.each(LOOKS.flatMap(({ id }) => [[id, 'light'] as const, [id, 'dark'] as const]))(
    'aims and drops in the %s look, %s',
    async (look, scheme) => {
      applyLook(look)
      applyScheme(scheme)
      const user = local()
      await user.click(cell(1, 1))
      await user.click(cell(1, 2))
      await user.click(button('Bom gebruiken'))
      await user.click(cell(1, 1))
      await user.click(button('Laat vallen'))
      expect(status()).toHaveTextContent('Na de bom:')
    },
  )
})

describe('the end of a game with the eraser and the bomb', () => {
  it('offers the replay and no summary, since its moves are not judged', async () => {
    const user = local()
    for (let column = 1; column <= 5; column++) {
      await user.click(cell(1, column))
      if (column < 5) await user.click(cell(3, column))
    }
    expect(button('Kijk terug')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Bekijk samenvatting' })).not.toBeInTheDocument()
  })
})

describe('the eraser and the bomb in a room', () => {
  const config = roomConfig(0, [...SHAPES], FIELD, true)
  const moves: Move[] = [
    { player: 'cross', x: 0, y: 0 },
    { player: 'circle', x: 1, y: 1 },
  ]
  const state = (played: Move[] = moves, you: 'X' | 'O' = 'X'): StartedState => {
    const message: StateMessage = {
      type: 'state',
      code: 'BCDF',
      seats: 2,
      you,
      round: 0,
      field: FIELD,
      tools: true,
      players: [
        { id: 'X', shape: 'cross', name: 'Anna', connected: true },
        { id: 'O', shape: 'circle', name: 'Bo', connected: true },
      ],
      config: { ...config, players: [...config.players] },
      moves: played,
    }
    return { ...message, config: { ...config, players: [...config.players] } }
  }
  const erase = async () => {
    const user = userEvent.setup()
    await user.click(button('Gum gebruiken'))
    await user.click(cell(2, 2))
    return user
  }

  it('sends the move with its kind, only after the confirm button', async () => {
    const send = vi.fn()
    render(<OnlineGame state={state()} send={send} />)
    const user = await erase()
    expect(status()).toHaveTextContent('De pion van Bo gaat weg')
    expect(send).not.toHaveBeenCalled()
    await user.click(button('Gum uit'))
    expect(send).toHaveBeenCalledExactlyOnceWith({ type: 'move', x: 1, y: 1, kind: 'erase' })
    expect(button('Gum gebruiken')).toHaveAttribute('aria-pressed', 'false')
  })

  it('offers the replay and no summary at the end of a game', () => {
    const won = [0, 1, 2, 3, 4].flatMap((x): Move[] => [
      { player: 'cross', x, y: 0 },
      ...(x < 4 ? [{ player: 'circle', x, y: 2 }] : []),
    ])
    render(<OnlineGame state={state(won)} send={vi.fn()} />)
    expect(button('Kijk terug')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Bekijk samenvatting' })).not.toBeInTheDocument()
  })

  it('has no buttons on another player’s turn', () => {
    render(<OnlineGame state={state(moves, 'O')} send={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /gebruiken$/ })).toBeNull()
  })

  it('puts the tool down when the connection is lost or the turn passes', async () => {
    const { rerender } = render(<OnlineGame state={state()} send={vi.fn()} />)
    await erase()
    rerender(<OnlineGame state={state()} send={vi.fn()} connected={false} />)
    expect(screen.queryByRole('button', { name: /gebruiken$/ })).toBeNull()
    expect(marks()).toEqual([])
    rerender(<OnlineGame state={state()} send={vi.fn()} />)
    expect(button('Gum gebruiken')).toHaveAttribute('aria-pressed', 'false')

    await erase()
    rerender(
      <OnlineGame state={state([...moves, { player: 'cross', x: 3, y: 3 }])} send={vi.fn()} />,
    )
    expect(marks()).toEqual([])
    expect(within(status()).queryByText(/gaat weg/)).toBeNull()
  })
})
