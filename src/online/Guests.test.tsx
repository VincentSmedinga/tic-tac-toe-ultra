import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Move } from '../../shared/game/index.ts'
import type { StateMessage } from '../../shared/protocol.ts'
import { roomConfig } from '../../shared/room.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import { ARRIVAL_MS } from './guest-state.ts'
import { OnlineGame } from './OnlineGame.tsx'
import type { StartedState } from './started.ts'

type Guests = NonNullable<StateMessage['guests']>

/** A room of house 123456 where Anna (X, cross) and Bas (O, circle) play, as `you` sees it. */
function room(you: string, guests: Guests = [], moves: Move[] = []): StartedState {
  const config = roomConfig(0, ['cross', 'circle'])
  return {
    type: 'state',
    code: 'BCDF',
    you,
    field: { width: 3, height: 3, winLength: 3 },
    seats: 2,
    round: 0,
    players: [
      { id: 'X', name: 'Anna', shape: 'cross', connected: true },
      { id: 'O', name: 'Bas', shape: 'circle', connected: true },
    ],
    config: { ...config, players: [...config.players] },
    moves,
    house: '123456',
    guests,
  }
}

const cor: Guests[number] = { id: 'g1', name: 'Cor', shape: 'moon' }

/** The cross wins on the top row. */
const xWins: Move[] = [
  { player: 'cross', x: 0, y: 0 },
  { player: 'circle', x: 0, y: 1 },
  { player: 'cross', x: 1, y: 0 },
  { player: 'circle', x: 1, y: 1 },
  { player: 'cross', x: 2, y: 0 },
]

afterEach(() => {
  vi.useRealTimers()
  setLanguage('nl')
})

describe('the guests of a room', () => {
  it('shows the players who watches, by the board', () => {
    render(<OnlineGame state={room('O', [cor])} send={vi.fn()} />)
    const row = screen.getByRole('list', { name: 'Kijken mee:' })
    expect(within(row).getByText('Cor')).toBeVisible()
  })

  it('says "<naam> kijkt mee" for a while when a guest comes in, not for those already there', () => {
    vi.useFakeTimers()
    const { rerender } = render(<OnlineGame state={room('O', [cor])} send={vi.fn()} />)
    expect(screen.queryByText('Cor kijkt mee')).toBeNull()
    const dirk = { id: 'g2', name: 'Dirk' }
    rerender(<OnlineGame state={room('O', [cor, dirk])} send={vi.fn()} />)
    expect(screen.getByText('Dirk kijkt mee')).toBeVisible()
    act(() => {
      vi.advanceTimersByTime(ARRIVAL_MS)
    })
    expect(screen.queryByText('Dirk kijkt mee')).toBeNull()
  })

  it('lets a guest watch without playing, and stop at any time', async () => {
    const send = vi.fn()
    render(<OnlineGame state={room('g1', [cor], xWins.slice(0, 2))} send={send} />)
    expect(screen.getByText('Je kijkt mee.')).toBeVisible()
    // The board can't be played on.
    for (const cell of screen.getAllByRole('button', { name: /^Rij / }))
      expect(cell).toHaveAttribute('aria-disabled', 'true')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Stoppen met kijken' }))
    expect(send).toHaveBeenCalledWith({ type: 'leave' })
  })

  it('offers a guest no rematch at the end, only to watch it again or stop', () => {
    render(<OnlineGame state={room('g1', [cor], xWins)} send={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Nog een keer' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Stoppen met kijken' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Kijk terug' })).toBeVisible()
  })

  it('lets the owner of the room invite a guest with a shape for the next round, and nobody else', async () => {
    const send = vi.fn()
    const shapeless = { id: 'g2', name: 'Dirk' }
    const { unmount } = render(<OnlineGame state={room('X', [cor, shapeless])} send={send} />)
    expect(
      screen.queryByRole('button', { name: 'Nodig Dirk uit voor de volgende ronde' }),
    ).toBeNull()
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Nodig Cor uit voor de volgende ronde' }))
    expect(send).toHaveBeenCalledWith({ type: 'invite-guest', guest: 'g1' })
    unmount()
    render(<OnlineGame state={room('O', [cor])} send={send} />)
    expect(screen.queryByRole('button', { name: /Nodig .* uit/ })).toBeNull()
  })

  it('says who is invited, and offers no invitation when the field takes nobody more', () => {
    const state = room('X', [{ ...cor, invited: true }])
    const { unmount } = render(<OnlineGame state={state} send={vi.fn()} />)
    expect(
      within(screen.getByRole('list', { name: 'Kijken mee:' })).getByText('uitgenodigd'),
    ).toBeVisible()
    unmount()
    const full = room('X', [{ id: 'g2', name: 'Dirk', shape: 'star' }])
    full.players.push({ id: '3', name: 'Eva', shape: 'heart', connected: true })
    render(<OnlineGame state={full} send={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /Nodig .* uit/ })).toBeNull()
  })

  it('asks an invited guest whether they play from the next round', async () => {
    const send = vi.fn()
    render(<OnlineGame state={room('g1', [{ ...cor, invited: true }])} send={send} />)
    const card = screen.getByRole('region', { name: 'Anna vraagt of je meespeelt' })
    expect(card).toHaveTextContent('Vanaf de volgende ronde.')
    const user = userEvent.setup()
    await user.click(within(card).getByRole('button', { name: 'Speel mee' }))
    await user.click(within(card).getByRole('button', { name: 'Nee, dank je' }))
    expect(send.mock.calls).toEqual([
      [{ type: 'answer', yes: true }],
      [{ type: 'answer', yes: false }],
    ])
  })

  it('tells a guest who got a seat, and the others, that they play from the next round', () => {
    const state = room('3')
    state.players.push({ id: '3', name: 'Cor', shape: 'moon', connected: true })
    const { unmount } = render(<OnlineGame state={state} send={vi.fn()} />)
    expect(screen.getByText('Je speelt mee vanaf de volgende ronde.')).toBeVisible()
    unmount()
    render(<OnlineGame state={{ ...state, you: 'X' }} send={vi.fn()} />)
    expect(screen.getByText('Cor speelt mee vanaf de volgende ronde.')).toBeVisible()
  })
})

describe.each([
  {
    language: 'en',
    row: 'Watching:',
    you: 'You are watching.',
    stop: 'Stop watching',
    invite: 'Invite Cor to the next round',
    asks: 'Anna asks you to play',
    yes: 'Play',
    arrived: 'Dirk is watching',
  },
  {
    language: 'fy',
    row: 'Sjogge mei:',
    you: 'Do sjochst mei.',
    stop: 'Ophâlde mei sjen',
    invite: 'Noegje Cor út foar de folgjende ronde',
    asks: 'Anna freget oft do meidochst',
    yes: 'Doch mei',
    arrived: 'Dirk sjocht mei',
  },
] as const)(
  'the guests of a room in $language',
  ({ language, row, you, stop, invite, asks, yes, arrived }) => {
    it('shows the guests to the owner, with the invitation and the news of one who comes in', () => {
      setLanguage(language)
      const { rerender } = render(<OnlineGame state={room('X', [cor])} send={vi.fn()} />)
      expect(screen.getByRole('list', { name: row })).toBeVisible()
      expect(screen.getByRole('button', { name: invite })).toBeVisible()
      rerender(<OnlineGame state={room('X', [cor, { id: 'g2', name: 'Dirk' }])} send={vi.fn()} />)
      expect(screen.getByText(arrived)).toBeVisible()
      expect(dutchLeaks(language)).toEqual([])
    })

    it('shows a guest that they watch, how to stop, and the invitation', () => {
      setLanguage(language)
      render(<OnlineGame state={room('g1', [{ ...cor, invited: true }])} send={vi.fn()} />)
      expect(screen.getByText(you)).toBeVisible()
      expect(screen.getByRole('button', { name: stop })).toBeVisible()
      const card = screen.getByRole('region', { name: asks })
      expect(within(card).getByRole('button', { name: yes })).toBeVisible()
      expect(dutchLeaks(language)).toEqual([])
    })
  },
)
