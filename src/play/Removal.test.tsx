import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyMove, createGame } from '../../shared/game/index.ts'
import type { GameState, Move } from '../../shared/game/index.ts'
import { setLanguage } from '../i18n/store.ts'
import { resetAnimations, setAnimations } from '../motion/preference.ts'
import { Board } from './Board.tsx'
import gameCss from './Game.css?raw'
import removalCss from './Removal.css?raw'

const start = createGame({
  width: 7,
  height: 7,
  winLength: 5,
  players: ['cross', 'circle'],
  tools: true,
})

function turn(game: GameState, x: number, y: number, kind?: Move['kind']): GameState {
  const { status } = game
  if (status.kind !== 'playing') throw new Error('over')
  const next = applyMove(game, { player: status.next, x, y, ...(kind ? { kind } : {}) })
  if (!next.ok) throw new Error(next.error)
  return next.state
}

/** A cross in the middle with a circle right of it and a cross elsewhere; circle to move. */
const before = turn(turn(turn(start, 3, 3), 4, 3), 0, 0)
const bombed = turn(before, 3, 3, 'bomb')
const erased = turn(before, 3, 3, 'erase')

const layer = () => document.querySelector('.removal')
const pawns = () => document.querySelectorAll<HTMLElement>('.removal-pawn')
const ghosts = () => document.querySelectorAll('.cell svg[data-ghost]')
const emptied = () => document.querySelectorAll('.cell[data-emptied]')
const cell = (name: string) => screen.getByRole('button', { name })
const show = (from: GameState, to: GameState) => {
  const view = render(<Board game={from} onPlay={vi.fn()} seed={1} />)
  view.rerender(<Board game={to} onPlay={vi.fn()} seed={1} />)
  return view
}

const lessMotion = () => {
  vi.spyOn(window, 'matchMedia').mockReturnValue(
    Object.assign(new EventTarget(), {
      matches: true,
      media: '(prefers-reduced-motion: reduce)',
    }) as unknown as MediaQueryList,
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  window.localStorage.clear()
  resetAnimations()
  delete document.documentElement.dataset.look
  delete document.documentElement.dataset.scheme
  act(() => {
    setLanguage('nl')
  })
})

describe('after a removal', () => {
  it('leaves a ghost per pawn and a dashed edge on every cell the bomb emptied', () => {
    render(<Board game={bombed} onPlay={vi.fn()} />)
    expect(ghosts()).toHaveLength(2)
    expect(emptied()).toHaveLength(5)
    const ghost = cell('Rij 4, kolom 4: leeg, net weg: kruis').querySelector('svg')
    expect(ghost).toHaveAttribute('stroke-dasharray', '3 8')
    expect(ghost?.style.stroke).toBe('var(--shape-cross)')
    expect(ghost?.querySelector('path')).not.toHaveAttribute('pathLength')
    expect(cell('Rij 4, kolom 5: leeg, net weg: cirkel')).toBeInTheDocument()
    expect(cell('Rij 3, kolom 4: leeg')).toHaveAttribute('data-emptied')
    // Opened on such a position, nothing plays.
    expect(layer()).toBeNull()
    expect(document.querySelector('[data-ghost-late]')).toBeNull()
  })

  it('leaves one ghost after the eraser, and the cell can be played at once', () => {
    const onPlay = vi.fn()
    render(<Board game={erased} onPlay={onPlay} />)
    expect(emptied()).toHaveLength(1)
    const free = cell('Rij 4, kolom 4: leeg, net weg: kruis')
    expect(free).toHaveAttribute('aria-disabled', 'false')
    act(() => {
      free.click()
    })
    expect(onPlay).toHaveBeenCalledWith({ x: 3, y: 3 })
  })

  it('forgets the ghosts with the next move', () => {
    show(bombed, turn(bombed, 6, 6))
    expect(ghosts()).toHaveLength(0)
    expect(emptied()).toHaveLength(0)
  })

  it.each([
    ['en', 'Row 4, column 4: empty, just gone: cross'],
    ['fy', 'Rige 4, kolom 4: leech, krekt fuort: krús'],
  ] as const)('names an emptied cell in %s', (language, name) => {
    act(() => {
      setLanguage(language)
    })
    render(<Board game={erased} onPlay={vi.fn()} />)
    expect(cell(name)).toBeInTheDocument()
  })

  it.each(['drawn', 'playful', 'calm'])('marks them in the %s look, light and dark', (look) => {
    for (const scheme of ['light', 'dark']) {
      document.documentElement.dataset.look = look
      document.documentElement.dataset.scheme = scheme
      const view = render(<Board game={bombed} onPlay={vi.fn()} />)
      expect(ghosts()).toHaveLength(2)
      expect(emptied()).toHaveLength(5)
      view.unmount()
    }
  })
})

describe('the removal that plays', () => {
  it('drops a bomb, sends out a ring and throws the pawns outward', () => {
    show(before, bombed)
    expect(layer()).toHaveAttribute('data-variant', 'bomb')
    expect(layer()).toHaveAttribute('aria-hidden', 'true')
    expect(document.querySelector('.removal-ring')).not.toBeNull()
    expect(pawns()).toHaveLength(2)
    expect(pawns()[1]?.style.getPropertyValue('--away-x')).toBe('1')
    expect(document.querySelectorAll('[data-ghost-late]')).toHaveLength(5)
    // No shape is written because of it.
    expect(document.querySelector('[data-arrival]')).toBeNull()
  })

  it('brings in the eraser, without a ring', () => {
    show(before, erased)
    expect(layer()).toHaveAttribute('data-variant', 'erase')
    expect(document.querySelector('.removal-ring')).toBeNull()
    expect(pawns()).toHaveLength(1)
  })

  it.each([
    ['less motion', lessMotion],
    [
      'the animations off',
      () => {
        setAnimations(false)
      },
    ],
  ])('only fades with %s', (_, choose) => {
    choose()
    show(before, bombed)
    expect(layer()).toHaveAttribute('data-variant', 'fade')
    expect(document.querySelector('.removal-tool, .removal-ring')).toBeNull()
  })

  it('is taken away when it is over', () => {
    vi.useFakeTimers()
    show(before, bombed)
    act(() => {
      vi.advanceTimersByTime(750)
    })
    expect(layer()).toBeNull()
    expect(ghosts()).toHaveLength(2)
  })

  it('ends when a mark is placed', () => {
    const view = show(before, bombed)
    view.rerender(<Board game={turn(bombed, 3, 3)} onPlay={vi.fn()} seed={1} />)
    expect(layer()).toBeNull()
  })

  it('writes no shape when stepping back over a removal brings a pawn back', () => {
    show(erased, before)
    expect(layer()).toBeNull()
    expect(document.querySelector('[data-arrival]')).toBeNull()
  })

  it('moves only transforms, opacity and strokes', () => {
    const frames = [
      ...`${removalCss}\n${gameCss}`.matchAll(/@keyframes (?:removal-|ghost-in)[\s\S]*?\n}/g),
    ]
    expect(frames.length).toBeGreaterThan(4)
    expect(frames.some(([keyframes]) => keyframes.startsWith('@keyframes ghost-in'))).toBe(true)
    for (const [keyframes] of frames) {
      for (const [, property] of keyframes.matchAll(/^\s+([a-z-]+):/gm)) {
        expect(['transform', 'opacity', 'stroke-dasharray', 'stroke-dashoffset']).toContain(
          property,
        )
      }
    }
    expect(gameCss).not.toMatch(/\.cell\[data-emptied\][^{]*\{[^}]*border/)
  })
})
