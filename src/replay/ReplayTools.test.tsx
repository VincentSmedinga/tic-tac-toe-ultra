import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { analyseGame } from '../../shared/game/index.ts'
import type { GameConfig, Move } from '../../shared/game/index.ts'
import { applyLook, LOOKS } from '../appearance/look.ts'
import { applyScheme } from '../appearance/scheme.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import { Replay } from './Replay.tsx'

const CONFIG: GameConfig = {
  width: 7,
  height: 7,
  winLength: 5,
  players: ['cross', 'circle'],
  tools: true,
}

const at = (player: string, x: number, y: number): Move => ({ player, x, y })

// Anna erases Ben's first pawn on move 3; Ben's bomb on move 6 takes two of Anna's and one of his own.
const MOVES: Move[] = [
  at('cross', 0, 0),
  at('circle', 1, 1),
  { ...at('cross', 1, 1), kind: 'erase' },
  at('circle', 1, 0),
  at('cross', 0, 1),
  { ...at('circle', 0, 0), kind: 'bomb' },
]

const PLAYERS = [
  { id: 'cross', name: 'Anna' },
  { id: 'circle', name: 'Ben' },
]

const analyse = vi.fn((config: GameConfig, moves: readonly Move[]) =>
  Promise.resolve(analyseGame(config, moves)),
)

const show = () => {
  render(<Replay config={CONFIG} moves={MOVES} players={PLAYERS} analyse={analyse} />)
  return userEvent.setup()
}
const button = (name: string) => screen.getByRole('button', { name })
const cell = (row: number, column: number) =>
  screen.getByRole('button', {
    name: new RegExp(`^Rij ${row.toString()}, kolom ${column.toString()}:`),
  })
const status = () => screen.getByRole('status')
const layer = () => document.querySelector('.removal')

async function step(user: ReturnType<typeof userEvent.setup>, times: number) {
  for (let count = 0; count < times; count++) await user.click(button('Een zet verder'))
}

afterEach(() => {
  setLanguage('nl')
})

describe('the replay of a game with bom en gum', () => {
  it('says what was used on a step that removes, and in full which pawns went', async () => {
    const user = show()
    await step(user, 3)
    expect(status()).toHaveTextContent('Zet 3: gum van Anna')
    expect(status()).toHaveTextContent('Anna gumde uit: cirkel van Ben, rij 2, kolom 2.')
    await step(user, 3)
    expect(status()).toHaveTextContent('Zet 6: bom van Ben, 3 weg')
    expect(status()).toHaveTextContent('Ben liet de bom vallen op rij 1, kolom 1.')
  })

  it('shows the ghosts and plays the removal on a step forward', async () => {
    const user = show()
    await step(user, 3)
    expect(cell(2, 2)).toHaveAccessibleName('Rij 2, kolom 2: leeg, net weg: cirkel')
    expect(layer()).toHaveAttribute('data-variant', 'erase')
    await step(user, 3)
    expect(cell(1, 1)).toHaveAccessibleName('Rij 1, kolom 1: leeg, net weg: kruis')
    expect(layer()).toHaveAttribute('data-variant', 'bomb')
    // The cell the bomb was aimed at is not marked as the move just made.
    expect(cell(1, 1)).not.toHaveAttribute('data-last')
  })

  it('puts the pawns back on a step back, without an animation', async () => {
    const user = show()
    await step(user, 3)
    await user.click(button('Een zet terug'))
    expect(cell(2, 2)).toHaveAccessibleName('Rij 2, kolom 2: cirkel')
    expect(layer()).toBeNull()
    expect(cell(2, 2).querySelector('.shape-arriving')).toBeNull()
  })

  it('shows the ghosts of a step it is jumped to, without the animation', async () => {
    const user = show()
    await user.click(button('Naar het einde'))
    expect(cell(1, 1)).toHaveAccessibleName('Rij 1, kolom 1: leeg, net weg: kruis')
    expect(layer()).toBeNull()
  })

  it('plays the removal when the slider is dragged one step on', async () => {
    const user = show()
    await step(user, 2)
    fireEvent.change(screen.getByRole('slider'), { target: { value: '3' } })
    expect(cell(2, 2)).toHaveAccessibleName('Rij 2, kolom 2: leeg, net weg: cirkel')
    expect(layer()).toHaveAttribute('data-variant', 'erase')
  })

  it('has no ranks, no list of judged moves and no summary', async () => {
    const user = show()
    await user.click(button('Naar het einde'))
    expect(analyse).not.toHaveBeenCalled()
    expect(screen.queryByText('Zetten beoordelen…')).not.toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Beoordeelde zetten' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Samenvatting' })).not.toBeInTheDocument()
  })

  it.each([
    ['en', 'One move forward', 'Move 3: Anna used the eraser', 'Move 6: Ben used the bomb, 3 gone'],
    ['fy', 'Ien set fierder', 'Set 3: gom fan Anna', 'Set 6: bom fan Ben, 3 fuort'],
  ] as const)('reads in %s', async (language, forward, erased, bombed) => {
    setLanguage(language)
    const user = show()
    for (let count = 0; count < 3; count++) await user.click(button(forward))
    expect(status()).toHaveTextContent(erased)
    for (let count = 0; count < 3; count++) await user.click(button(forward))
    expect(status()).toHaveTextContent(bombed)
    expect(dutchLeaks(language)).toEqual([])
  })

  it.each(LOOKS.flatMap(({ id }) => [[id, 'light'] as const, [id, 'dark'] as const]))(
    'shows a step that removes in the %s look, %s',
    async (look, scheme) => {
      applyLook(look)
      applyScheme(scheme)
      const user = show()
      await step(user, 3)
      expect(status()).toHaveTextContent('Zet 3: gum van Anna')
      expect(layer()).not.toBeNull()
    },
  )
})
