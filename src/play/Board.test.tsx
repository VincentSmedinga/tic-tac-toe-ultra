import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyMove, createGame, OUTLINES } from '../../shared/game/index.ts'
import type { GameConfig, GameState } from '../../shared/game/index.ts'
import { arrivalEnd, arrivalPlan } from '../motion/arrival.ts'
import { resetAnimations, setAnimations } from '../motion/preference.ts'
import { strokeLengths } from '../shapes/length.ts'
import { Board } from './Board.tsx'
import gameCss from './Game.css?raw'
import { boardLines } from './lines.ts'

const board = (config: Partial<GameConfig> = {}) =>
  createGame({ width: 3, height: 3, winLength: 3, players: ['cross', 'circle'], ...config })

describe('Board', () => {
  it('has a cell for every place on the field, whatever its shape', () => {
    render(<Board game={board({ width: 7, height: 5, winLength: 5 })} onPlay={vi.fn()} />)
    expect(screen.getAllByRole('button', { name: /^Rij / })).toHaveLength(35)
    expect(screen.getByRole('button', { name: 'Rij 5, kolom 7: leeg' })).toBeVisible()
  })

  it('tells its frame how many columns and rows there are, so that it can size the cells', () => {
    const { container } = render(
      <Board game={board({ width: 9, height: 5, winLength: 5 })} onPlay={vi.fn()} />,
    )
    const frame = container.querySelector<HTMLElement>('.board-frame')
    expect(frame?.style.getPropertyValue('--columns')).toBe('9')
    expect(frame?.style.getPropertyValue('--rows')).toBe('5')
  })

  describe('the lines', () => {
    const linesOf = (container: HTMLElement, axis: string) =>
      [...container.querySelectorAll<SVGElement>(`.board-line[data-axis="${axis}"]`)].map((line) =>
        Number(line.dataset.after),
      )

    it('are between the cells and none around the field', () => {
      const { container } = render(
        <Board game={board({ width: 7, height: 5, winLength: 5 })} onPlay={vi.fn()} />,
      )
      // One line between every two columns and every two rows: six down and four across.
      expect(linesOf(container, 'vertical')).toEqual([1, 2, 3, 4, 5, 6])
      expect(linesOf(container, 'horizontal')).toEqual([1, 2, 3, 4])
      // A picture in units of one cell, so a line at 3 is after the third column whatever the size.
      expect(container.querySelector('.board-lines')).toHaveAttribute('viewBox', '0 0 7 5')
      const straight = container.querySelector('.board-line[data-axis="vertical"][data-after="3"]')
      expect(straight?.querySelector('.board-line-straight')).toHaveAttribute('d', 'M3 0 L3 5')
    })

    it('make a 3 × 3 two lines across and two down', () => {
      const { container } = render(<Board game={board()} onPlay={vi.fn()} />)
      expect(linesOf(container, 'vertical')).toHaveLength(2)
      expect(linesOf(container, 'horizontal')).toHaveLength(2)
    })

    it('are not part of the field: hidden from assistive technology, behind the cells', () => {
      const { container } = render(<Board game={board()} onPlay={vi.fn()} />)
      const picture = container.querySelector('.board-lines')
      expect(picture).toHaveAttribute('aria-hidden', 'true')
      expect(picture?.querySelectorAll('button')).toHaveLength(0)
      expect(screen.getAllByRole('button', { name: /^Rij / })).toHaveLength(9)
    })

    it('have a straight and a hand-drawn version of every line, each line its own', () => {
      const lines = boardLines(5, 5)
      expect(lines).toHaveLength(8)
      expect(new Set(lines.map((line) => line.hand)).size).toBe(8)
      expect(new Set(lines.map((line) => line.weight)).size).toBeGreaterThan(1)
      // The same field is drawn the same way every time, so nothing flickers on a new render.
      expect(boardLines(5, 5)).toEqual(lines)
      for (const { weight } of lines) expect(weight).toBeGreaterThanOrEqual(0.85)
    })

    it('keep every cell of a bigger field the size of a finger: cells have no gap or border', () => {
      // The declarations of the rule that starts with this selector, up to its closing brace.
      const rule = (selector: string) => {
        const start = gameCss.indexOf(`\n${selector} {`)
        return start < 0 ? '' : gameCss.slice(start, gameCss.indexOf('}', start))
      }
      expect(rule('.board')).toContain('display: grid')
      expect(rule('.board')).not.toMatch(/\bgap\b/)
      expect(rule('.board-frame')).not.toMatch(/--gap/)
      expect(rule('.cell')).toMatch(/border:\s*0/)
      expect(rule('.cell')).toMatch(/aspect-ratio:\s*1/)
      expect(rule('.board-frame')).toMatch(/--cell-min:\s*2\.75rem/)
    })

    it('are no reason to leave out the field of a wide board: it keeps all cells, in one frame', () => {
      const { container } = render(
        <Board game={board({ width: 11, height: 11, winLength: 5 })} onPlay={vi.fn()} />,
      )
      expect(container.querySelector('.board-frame')).not.toHaveAttribute('data-dense')
      expect(screen.getAllByRole('button', { name: /^Rij / })).toHaveLength(121)
    })
  })

  describe('what is on a cell', () => {
    const tapped = (...moves: [number, number][]) => {
      let game = board()
      for (const [x, y] of moves) {
        if (game.status.kind !== 'playing') throw new Error('bad test game')
        const result = applyMove(game, { player: game.status.next, x, y })
        if (!result.ok) throw new Error('bad test game')
        game = result.state
      }
      return game
    }

    it('marks every cell of a winning line, a corner once, by a patch behind the shape', () => {
      // Cross wins the top row and the left column at once with the corner.
      const game = tapped([1, 0], [1, 1], [2, 0], [2, 1], [0, 1], [2, 2], [0, 2], [1, 2], [0, 0])
      expect(game.status.kind).toBe('won')
      render(<Board game={game} onPlay={vi.fn()} />)
      const winning = screen
        .getAllByRole('button', { name: /^Rij / })
        .filter((cell) => cell.hasAttribute('data-winning'))
      expect(winning).toHaveLength(5)
      expect(gameCss).toMatch(
        /\.cell\[data-winning\]::before \{[^}]*background: color-mix\([^}]*var\(--win\)/,
      )
      // The patch of a cell keeps away from the lines: it is smaller than the cell.
      expect(gameCss).toMatch(/\.cell::before \{[^}]*inset: calc\(var\(--line-width\) \/ 2 \+ /)
    })

    it('tells the last move, a taken cell and an empty one apart by more than colour', () => {
      render(<Board game={tapped([1, 1])} onPlay={vi.fn()} lastMove={{ x: 1, y: 1 }} />)
      const taken = screen.getByRole('button', { name: 'Rij 2, kolom 2: kruis' })
      const empty = screen.getByRole('button', { name: 'Rij 1, kolom 1: leeg' })
      expect(taken).toHaveAttribute('data-last')
      expect(taken.querySelector('svg')).not.toBeNull()
      expect(empty.querySelector('svg')).toBeNull()
      expect(empty).not.toHaveAttribute('data-last')
      expect(taken).toHaveAttribute('aria-disabled', 'true')
      expect(empty).toHaveAttribute('aria-disabled', 'false')
    })
  })

  it('is one tab stop on a field of 361 cells, with a hint for the keyboard', () => {
    render(<Board game={board({ width: 19, height: 19, winLength: 9 })} onPlay={vi.fn()} />)
    const stops = screen
      .getAllByRole('button', { name: /^Rij / })
      .filter((cell) => cell.getAttribute('tabindex') === '0')
    expect(stops).toHaveLength(1)
    expect(screen.getByRole('group', { name: 'Speelveld' })).toHaveAccessibleDescription(
      'Ga met de pijltjestoetsen over het veld.',
    )
  })

  it('moves over a big field with the arrow keys, Home and End, row by row', async () => {
    render(<Board game={board({ width: 9, height: 9, winLength: 5 })} onPlay={vi.fn()} />)
    const user = userEvent.setup()
    await user.tab()
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowRight}{ArrowRight}{ArrowRight}')
    expect(screen.getByRole('button', { name: 'Rij 3, kolom 4: leeg' })).toHaveFocus()
    await user.keyboard('{End}')
    expect(screen.getByRole('button', { name: 'Rij 3, kolom 9: leeg' })).toHaveFocus()
    await user.keyboard('{ArrowRight}{ArrowDown}')
    expect(screen.getByRole('button', { name: 'Rij 4, kolom 9: leeg' })).toHaveFocus()
    await user.keyboard('{Home}')
    expect(screen.getByRole('button', { name: 'Rij 4, kolom 1: leeg' })).toHaveFocus()
  })

  it('plays the cell the keyboard is on, with Enter', async () => {
    const onPlay = vi.fn()
    render(<Board game={board({ width: 5, height: 5, winLength: 5 })} onPlay={onPlay} />)
    const user = userEvent.setup()
    await user.tab()
    await user.keyboard('{ArrowDown}{ArrowRight}{Enter}')
    expect(onPlay).toHaveBeenCalledWith({ x: 1, y: 1 })
  })

  it('is no tab stop at all when it is only looked at', () => {
    render(<Board game={board()} onPlay={vi.fn()} focusable={false} />)
    for (const cell of screen.getAllByRole('button', { name: /^Rij / })) {
      expect(cell).toHaveAttribute('tabindex', '-1')
    }
  })

  it('remembers the cell that was tapped as the one the keyboard is on', async () => {
    render(<Board game={board({ width: 5, height: 5, winLength: 5 })} onPlay={vi.fn()} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Rij 3, kolom 3: leeg' }))
    expect(screen.getByRole('button', { name: 'Rij 3, kolom 3: leeg' })).toHaveAttribute(
      'tabindex',
      '0',
    )
  })
})

describe('writing a shape', () => {
  const originalMatchMedia = window.matchMedia.bind(window)
  const play = (game: GameState, x: number, y: number) => {
    if (game.status.kind !== 'playing') throw new Error('the game is over')
    const result = applyMove(game, { player: game.status.next, x, y })
    if (!result.ok) throw new Error(result.error)
    return result.state
  }
  const cell = (name: string) => screen.getByRole('button', { name })

  /** Every `animate` call, with the element it was made on. */
  const animated = () => {
    const calls: { element: Element; cancel: ReturnType<typeof vi.fn> }[] = []
    stubAnimate(function (this: Element) {
      const cancel = vi.fn()
      calls.push({ element: this, cancel })
      return { cancel }
    })
    return calls
  }

  // jsdom has no Web Animations API: a browser's `animate` is stood in for.
  const stubAnimate = (implementation: (this: Element, frames: unknown) => unknown) => {
    Object.defineProperty(Element.prototype, 'animate', {
      value: implementation,
      configurable: true,
      writable: true,
    })
  }

  afterEach(() => {
    vi.restoreAllMocks()
    window.matchMedia = originalMatchMedia
    Reflect.deleteProperty(Element.prototype, 'animate')
    window.localStorage.clear()
    resetAnimations()
  })

  it('shows the variant that was picked for the move, on the shape that was placed', () => {
    const empty = board()
    const { rerender } = render(<Board game={empty} onPlay={vi.fn()} seed={42} />)
    const first = play(empty, 1, 1)
    rerender(<Board game={first} onPlay={vi.fn()} seed={42} />)
    const kruis = cell('Rij 2, kolom 2: kruis').querySelector('svg')
    expect(kruis).toHaveAttribute(
      'data-arrival',
      arrivalPlan(42, 0, strokeLengths('cross')).variant,
    )

    const second = play(first, 0, 0)
    rerender(<Board game={second} onPlay={vi.fn()} seed={42} />)
    // The move before keeps its variant; the new shape is written in a variant of its own.
    expect(cell('Rij 2, kolom 2: kruis').querySelector('svg')).toHaveAttribute(
      'data-arrival',
      arrivalPlan(42, 0, strokeLengths('cross')).variant,
    )
    const cirkel = cell('Rij 1, kolom 1: cirkel').querySelector('svg')
    expect(cirkel).toHaveAttribute(
      'data-arrival',
      arrivalPlan(42, 1, strokeLengths('circle')).variant,
    )
    expect(cirkel?.getAttribute('data-arrival')).not.toBe(kruis?.getAttribute('data-arrival'))
  })

  it('writes the strokes of the new shape, and lets them finish when the next move is played', () => {
    const calls = animated()
    const empty = board()
    const { rerender } = render(<Board game={empty} onPlay={vi.fn()} seed={1} />)
    expect(calls).toHaveLength(0)

    const first = play(empty, 1, 1)
    rerender(<Board game={first} onPlay={vi.fn()} seed={1} />)
    // A cross has two strokes, and they are the ones of the cell that was played.
    expect(calls).toHaveLength(2)
    const svg = cell('Rij 2, kolom 2: kruis').querySelector('svg')
    for (const { element } of calls) expect(element.closest('svg')).toBe(svg)

    rerender(<Board game={play(first, 0, 0)} onPlay={vi.fn()} seed={1} />)
    // The new shape (a circle: one stroke) is written too, and the cross is not cut off or begun again.
    expect(calls).toHaveLength(3)
    for (const { cancel } of calls) expect(cancel).not.toHaveBeenCalled()
  })

  it('stops the writing of shapes that are taken off the field', () => {
    const calls = animated()
    const first = play(board(), 1, 1)
    const { rerender } = render(<Board game={board()} onPlay={vi.fn()} seed={1} />)
    rerender(<Board game={first} onPlay={vi.fn()} seed={1} />)
    rerender(<Board game={board()} onPlay={vi.fn()} seed={1} />)
    for (const { cancel } of calls) expect(cancel).toHaveBeenCalledOnce()
    expect(document.querySelector('[data-arrival]')).toBeNull()
  })

  it('writes nothing on a board that is first shown with moves on it, or one that is emptied', () => {
    const calls = animated()
    const played = play(play(board(), 0, 0), 1, 1)
    const { rerender } = render(<Board game={played} onPlay={vi.fn()} seed={1} />)
    expect(calls).toHaveLength(0)
    rerender(<Board game={board()} onPlay={vi.fn()} seed={1} />)
    expect(calls).toHaveLength(0)
    expect(document.querySelector('[data-arrival]')).toBeNull()
  })

  it('writes nothing when several shapes arrive at once, as when a replay jumps ahead', () => {
    const calls = animated()
    const { rerender } = render(<Board game={board()} onPlay={vi.fn()} seed={1} />)
    rerender(<Board game={play(play(board(), 0, 0), 1, 1)} onPlay={vi.fn()} seed={1} />)
    expect(calls).toHaveLength(0)
  })

  it('does not write again when it is drawn again without a new move', () => {
    const calls = animated()
    const { rerender } = render(<Board game={board()} onPlay={vi.fn()} seed={1} />)
    const first = play(board(), 1, 1)
    rerender(<Board game={first} onPlay={vi.fn()} seed={1} />)
    rerender(<Board game={{ ...first, cells: [...first.cells] }} onPlay={vi.fn()} seed={1} />)
    expect(calls).toHaveLength(2)
    for (const { cancel } of calls) expect(cancel).not.toHaveBeenCalled()
  })

  it('does not hold the game up: the next cell can be played while the shape is written', async () => {
    animated()
    const onPlay = vi.fn()
    const { rerender } = render(<Board game={board()} onPlay={onPlay} seed={1} />)
    rerender(<Board game={play(board(), 1, 1)} onPlay={onPlay} seed={1} />)
    await userEvent.setup().click(cell('Rij 1, kolom 1: leeg'))
    expect(onPlay).toHaveBeenCalledWith({ x: 0, y: 0 })
  })

  it('only fades the shape in when the system asks for less motion', () => {
    vi.stubGlobal(
      'matchMedia',
      (query: string) =>
        ({
          matches: query.includes('reduce'),
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    )
    const keyframes: unknown[] = []
    stubAnimate((frames) => {
      keyframes.push(frames)
      return { cancel: vi.fn() }
    })
    const { rerender } = render(<Board game={board()} onPlay={vi.fn()} seed={1} />)
    rerender(<Board game={play(board(), 1, 1)} onPlay={vi.fn()} seed={1} />)
    expect(keyframes).toEqual([[{ opacity: 0 }, { opacity: 1 }]])
  })

  it('writes nothing, and stops what is going on, when the animations are switched off', () => {
    const calls = animated()
    const { rerender } = render(<Board game={board()} onPlay={vi.fn()} seed={1} />)
    rerender(<Board game={play(board(), 1, 1)} onPlay={vi.fn()} seed={1} />)
    expect(calls).toHaveLength(2)
    act(() => {
      setAnimations(false)
    })
    for (const { cancel } of calls) expect(cancel).toHaveBeenCalled()
    expect(document.querySelector('[data-arrival]')).toBeNull()
    rerender(<Board game={play(play(board(), 1, 1), 0, 0)} onPlay={vi.fn()} seed={1} />)
    expect(calls).toHaveLength(2)
  })

  describe('the win colour', () => {
    // The cross wins the top row with the last move, at (2, 0).
    const almost = () => {
      let game = board()
      for (const [x, y] of [
        [0, 0],
        [0, 1],
        [1, 0],
        [1, 1],
      ] as const) {
        game = play(game, x, y)
      }
      return game
    }
    const winningCells = () =>
      screen
        .getAllByRole('button', { name: /^Rij / })
        .filter((cell) => cell.hasAttribute('data-winning'))

    it('waits until the winning shape is written, and then fades in', () => {
      animated()
      const before = almost()
      const { rerender } = render(<Board game={before} onPlay={vi.fn()} seed={3} />)
      const won = play(before, 2, 0)
      rerender(<Board game={won} onPlay={vi.fn()} seed={3} />)
      const plan = arrivalPlan(3, 4, strokeLengths('cross'))
      expect(winningCells()).toHaveLength(3)
      for (const cell of winningCells()) {
        expect(cell).toHaveAttribute('data-win-late')
        expect(cell.style.getPropertyValue('--win-delay')).toBe(`${arrivalEnd(plan).toString()}ms`)
      }
      expect(arrivalEnd(plan)).toBeGreaterThan(700)
      expect(gameCss).toMatch(/\.cell\[data-win-late\]::before \{[^}]*animation: win-in/)
      expect(gameCss).toMatch(/@keyframes win-in \{\s*from \{\s*opacity: 0;\s*\}\s*\}/)
    })

    it('is there at once on a board that is first shown won, and when nothing moves', () => {
      const won = play(almost(), 2, 0)
      render(<Board game={won} onPlay={vi.fn()} seed={3} />)
      expect(winningCells()).toHaveLength(3)
      expect(document.querySelector('[data-win-late]')).toBeNull()
    })

    it('is there at once when the animations are switched off', () => {
      animated()
      act(() => {
        setAnimations(false)
      })
      const before = almost()
      const { rerender } = render(<Board game={before} onPlay={vi.fn()} seed={3} />)
      rerender(<Board game={play(before, 2, 0)} onPlay={vi.fn()} seed={3} />)
      expect(winningCells()).toHaveLength(3)
      expect(document.querySelector('[data-win-late]')).toBeNull()
    })
  })

  it('leaves the status line and the names of the cells as they are', () => {
    animated()
    const { rerender } = render(<Board game={board()} onPlay={vi.fn()} seed={1} />)
    rerender(<Board game={play(board(), 1, 1)} onPlay={vi.fn()} seed={1} />)
    const svg = cell('Rij 2, kolom 2: kruis').querySelector('svg')
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getAllByRole('button', { name: /^Rij / })).toHaveLength(9)
  })
})

describe('a field with an outline', () => {
  const outlined = (outline: 'pyramid' | 'plus') =>
    createGame({
      width: OUTLINES[outline].width,
      height: OUTLINES[outline].height,
      winLength: 5,
      players: ['cross', 'circle'],
      outline,
    })
  const cell = (row: number, column: number) =>
    screen.getByRole('button', {
      name: `Rij ${row.toString()}, kolom ${column.toString()}: leeg`,
    })

  it.each([
    ['pyramid', 49],
    ['plus', 45],
  ] as const)('shows the cells of the %s only, each in its place', (outline, cells) => {
    const { container } = render(<Board game={outlined(outline)} onPlay={vi.fn()} />)
    expect(screen.getAllByRole('button', { name: /^Rij / })).toHaveLength(cells)
    const { width, height } = OUTLINES[outline]
    // The places without a cell are still there, empty, so that every cell keeps its place.
    expect(container.querySelectorAll('.board-hole')).toHaveLength(width * height - cells)
    expect(container.querySelector('.board')?.children).toHaveLength(width * height + 2)
    expect(container.querySelector('.board')).toHaveAttribute('data-outline', outline)
  })

  it('plays a cell where it is in the box', async () => {
    const onPlay = vi.fn()
    render(<Board game={outlined('pyramid')} onPlay={onPlay} />)
    await userEvent.click(cell(1, 7))
    expect(onPlay).toHaveBeenCalledWith({ x: 6, y: 0 })
  })

  it('has a line along every side of its cells, also round the edge, and none elsewhere', () => {
    // Every unit of a line, as "axis after along".
    const drawn = new Set(
      boardLines(9, 9, 'plus').flatMap(({ axis, after, from, to }) =>
        Array.from(
          { length: to - from },
          (_, step) => `${axis} ${after.toString()} ${(from + step).toString()}`,
        ),
      ),
    )
    // The top of the plus: its left edge, no line left of that, and its upper edge.
    expect(drawn).toContain('vertical 3 0')
    expect(drawn).not.toContain('vertical 2 0')
    expect(drawn).toContain('horizontal 0 3')
    expect(drawn).not.toContain('horizontal 0 2')
    // The left arm reaches the edge of the box.
    expect(drawn).toContain('vertical 0 3')
    expect(drawn).not.toContain('vertical 0 2')
    // 45 cells in a form with a way round of 36 sides: (45 × 4 + 36) / 2 sides.
    expect(drawn.size).toBe(108)
  })

  it('draws a rectangle as before: no line round it', () => {
    expect(boardLines(3, 3).map(({ after, from, to }) => [after, from, to])).toEqual([
      [1, 0, 3],
      [2, 0, 3],
      [1, 0, 3],
      [2, 0, 3],
    ])
  })

  it('is one tab stop, on its first cell', () => {
    render(<Board game={outlined('plus')} onPlay={vi.fn()} />)
    const stops = screen
      .getAllByRole('button', { name: /^Rij / })
      .filter((button) => button.tabIndex === 0)
    expect(stops).toEqual([cell(1, 4)])
  })

  it('steps over the places without a cell with the keys', async () => {
    const user = userEvent.setup()
    render(<Board game={outlined('plus')} onPlay={vi.fn()} />)
    await user.tab()
    expect(cell(1, 4)).toHaveFocus()
    // Nothing further left on this row, and Home is the first cell there is.
    await user.keyboard('{ArrowLeft}')
    expect(cell(1, 4)).toHaveFocus()
    await user.keyboard('{End}')
    expect(cell(1, 6)).toHaveFocus()
    await user.keyboard('{Home}')
    expect(cell(1, 4)).toHaveFocus()
    // Down to the long row, to its start, and nothing above that.
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{Home}')
    expect(cell(4, 1)).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(cell(4, 1)).toHaveFocus()
    await user.keyboard('{End}')
    expect(cell(4, 9)).toHaveFocus()
  })

  it('starts at the first cell again when the field changes under the keyboard', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<Board game={board()} onPlay={vi.fn()} />)
    await user.tab()
    rerender(<Board game={outlined('pyramid')} onPlay={vi.fn()} />)
    expect(cell(1, 7).tabIndex).toBe(0)
  })
})

describe('a side’s helper', () => {
  /** 2 against 1: the cross has a helper, which makes the third mark of the cross (move 2). */
  const team = () => {
    let game = board({ width: 5, height: 5, winLength: 4, helpers: ['cross'] })
    const moves = [
      { player: 'cross', x: 0, y: 0 },
      { player: 'circle', x: 4, y: 4 },
      { player: 'cross', x: 1, y: 0, helper: true as const },
      { player: 'circle', x: 4, y: 3 },
    ]
    for (const move of moves) {
      const result = applyMove(game, move)
      if (!result.ok) throw new Error(`refused ${JSON.stringify(move)}`)
      game = result.state
    }
    return game
  }
  const squire = (side: string) =>
    side === 'cross' ? { name: 'Duitsland', leader: null } : undefined

  it('is drawn in its side’s shape and colour, smaller and dotted, which a leader’s mark isn’t', () => {
    render(<Board game={team()} onPlay={vi.fn()} squire={squire} />)
    const leader = screen.getByRole('button', { name: /^Rij 1, kolom 1:/ }).querySelector('svg')
    const helper = screen.getByRole('button', { name: /^Rij 1, kolom 2:/ }).querySelector('svg')
    expect(leader).not.toHaveAttribute('data-helper')
    expect(leader?.querySelector('mask')).toBeNull()
    expect(helper).toHaveAttribute('data-helper')
    // The same colour, so the contrast tested for the shape holds for its helper (palette.test.ts).
    expect(helper?.style.stroke).toBe(leader?.style.stroke)
    expect(helper?.style.stroke).toBe('var(--shape-cross)')
    // Through a mask of dots, and at 84 % of its size.
    expect(helper?.querySelector('mask pattern, defs pattern')).not.toBeNull()
    expect(helper?.querySelector('g[mask] > g')?.getAttribute('transform')).toContain('scale(0.84)')
    // Written in with the same strokes as any mark.
    expect(helper?.querySelectorAll('path').length).toBe(leader?.querySelectorAll('path').length)
  })

  it('says who made a mark in words: the leader’s is as ever, the helper’s names it and its leader', () => {
    render(<Board game={team()} onPlay={vi.fn()} squire={squire} />)
    expect(screen.getByRole('button', { name: 'Rij 1, kolom 1: kruis' })).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Rij 1, kolom 2: kruis, Duitsland, schildknaap van jou' }),
    ).toBeVisible()
    // The other side's mark has no helper to name.
    expect(screen.getByRole('button', { name: 'Rij 5, kolom 5: cirkel' })).toBeVisible()
  })

  it('names the leader of a helper that isn’t yours', () => {
    render(
      <Board
        game={team()}
        onPlay={vi.fn()}
        squire={() => ({ name: 'Polen', leader: 'Frankrijk' })}
      />,
    )
    expect(
      screen.getByRole('button', {
        name: 'Rij 1, kolom 2: kruis, Polen, schildknaap van Frankrijk',
      }),
    ).toBeVisible()
  })

  it('is told by its flag alone: a board without a way to name it still draws the dots', () => {
    render(<Board game={team()} onPlay={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Rij 1, kolom 2: kruis' })).toHaveAttribute(
      'data-helper',
    )
  })

  it('never puts a gap or a border on a cell for it', () => {
    expect(gameCss).not.toMatch(/\.cell\[data-helper\][^{]*\{[^}]*(border|gap|margin)/)
  })
})
