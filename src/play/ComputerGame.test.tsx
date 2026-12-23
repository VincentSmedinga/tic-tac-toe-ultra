import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Cell } from '../../shared/game/index.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import { ComputerGame } from './ComputerGame.tsx'
import { botPause } from '../../shared/bots.ts'
import type { Thinker } from './think.ts'
import { thinkOffThread } from './think.ts'
import { clearRecordedGames, getRecordedGames, wantBot } from '../stats/playStyleRecord.ts'

type Moves = readonly (readonly [number, number])[]

/** Bots that play these cells (row, column, from 1) one after the other, each its own, at once. */
function scripted(moves: Readonly<Record<string, Moves>> = {}) {
  const left = new Map(Object.entries(moves).map(([player, cells]) => [player, [...cells]]))
  return vi.fn<Thinker>((_game, player) => {
    const move = left.get(player)?.shift()
    return Promise.resolve(move ? { y: move[0] - 1, x: move[1] - 1 } : null)
  })
}

/** Bots that answer when the test says so. */
function waiting() {
  let answer: (cell: Cell) => void = () => undefined
  const think = vi.fn<Thinker>(
    () =>
      new Promise((resolve) => {
        answer = resolve
      }),
  )
  return {
    think,
    answer: async (y: number, x: number) => {
      await act(async () => {
        answer({ x: x - 1, y: y - 1 })
        // First the hook gets the answer and starts its timer, so that it goes off before this one.
        await Promise.resolve()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
    },
  }
}

const atOnce = () => 0

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const group = (name: string) => within(screen.getByRole('group', { name }))
const status = () => screen.getByRole('status')
/** The row of a bot in "Wie speelt er mee?". */
const row = (name: string) => button(`${name} instellen`)
const add = () => button('+ Bot erbij')

/** The cell at row `y` and column `x`, counted from 1 like the labels do. */
const cell = (y: number, x: number) =>
  button(new RegExp(`^Rij ${y.toString()}, kolom ${x.toString()}:`))

async function start(think: Thinker, choose: readonly string[] = []) {
  const user = userEvent.setup()
  render(<ComputerGame think={think} pause={atOnce} />)
  for (const name of choose) await user.click(button(new RegExp(`^${name}`)))
  await user.click(button('Start'))
  return user
}

describe('a game against bots', () => {
  describe('the choices', () => {
    it('begin with the classic field, one bot of medium strength called "Bot", and you to start', () => {
      render(<ComputerGame />)
      expect(button(/^Klassiek/)).toHaveAttribute('aria-pressed', 'true')
      const list = group('Wie speelt er mee?')
      expect(list.getByText('Jij')).toBeVisible()
      expect(row('Bot')).toHaveAttribute('aria-expanded', 'false')
      expect(row('Bot')).toHaveAccessibleDescription('Gemiddeld')
      expect(add()).toBeEnabled()
      expect(add()).toHaveAccessibleDescription('Er kan er nog 1 bij.')
      expect(group('Wie begint?').getByRole('button', { name: 'Ik' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      expect(group('Wie begint?').getByRole('button', { name: 'Bot' })).toBeVisible()
      expect(group('Kies je vorm').getByRole('button', { name: 'kruis' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
    })

    it('begin with the bot the card "Zo speel jij" asked for', async () => {
      const user = userEvent.setup()
      wantBot({ level: 'hard', character: 'builder' })
      render(<ComputerGame />)
      expect(row('Bot')).toHaveAccessibleDescription('Moeilijk')
      await user.click(button(/^Groter/))
      await user.click(row('Bot'))
      expect(group('Karakter').getByRole('button', { name: /^Bouwer/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
    })

    it('open a bot to how strong it is and what it is like, one row at a time', async () => {
      const user = userEvent.setup()
      render(<ComputerGame />)
      await user.click(row('Bot'))
      expect(row('Bot')).toHaveAttribute('aria-expanded', 'true')
      // On the classic field the hard level can't be beaten, and there is no character.
      expect(group('Hoe sterk').getByRole('button', { name: /^Moeilijk/ })).toHaveTextContent(
        'niet te verslaan',
      )
      expect(screen.queryByRole('group', { name: 'Karakter' })).not.toBeInTheDocument()
      expect(screen.getByText('Op een groter veld kies je ook een karakter.')).toBeVisible()
      // The last bot can't go.
      expect(screen.queryByRole('button', { name: 'Weghalen' })).not.toBeInTheDocument()

      await user.click(button(/^Groter/))
      expect(group('Hoe sterk').getByRole('button', { name: /^Moeilijk/ })).toHaveTextContent(
        'denkt vooruit',
      )
      expect(
        group('Karakter')
          .getAllByRole('button')
          .map((choice) => choice.firstChild?.textContent),
      ).toEqual(['Gewoon', 'Verdediger', 'Aanvaller', 'Wildebras', 'Bouwer'])

      await user.click(add())
      await user.click(row('Bot 2'))
      expect(row('Bot 1')).toHaveAttribute('aria-expanded', 'false')
      expect(screen.getAllByRole('group', { name: 'Hoe sterk' })).toHaveLength(1)
    })

    it('add a bot like the last one, folded, with the focus on it, and say so', async () => {
      const user = userEvent.setup()
      render(<ComputerGame />)
      await user.click(button(/^Groter/))
      await user.click(row('Bot'))
      await user.click(button(/^Moeilijk/))
      await user.click(button(/^Aanvaller/))
      expect(row('Bot')).toHaveAccessibleDescription('Moeilijk, Aanvaller')
      expect(screen.getByText('Moeilijk · Aanvaller')).toBeVisible()

      await user.click(add())
      expect(row('Bot 2')).toHaveFocus()
      expect(row('Bot 2')).toHaveAttribute('aria-expanded', 'false')
      expect(row('Bot 2')).toHaveAccessibleDescription('Moeilijk, Aanvaller')
      expect(row('Bot 1')).toBeVisible()
      expect(status()).toHaveTextContent('Bot 2 erbij: Moeilijk, Aanvaller')
      expect(group('Wie begint?').getByRole('button', { name: 'Bot 1' })).toBeVisible()
      expect(add()).toHaveAccessibleDescription('Er kunnen er nog 2 bij.')
    })

    it('remove a bot, number the others again, and move the focus on', async () => {
      const user = userEvent.setup()
      render(<ComputerGame />)
      await user.click(button(/^Groter/))
      await user.click(add())
      await user.click(add())
      // Bot 1 has the circle, Bot 2 the square and Bot 3 the diamond.
      await user.click(row('Bot 2'))
      await user.click(button('Weghalen'))
      expect(row('Bot 2')).toHaveFocus()
      expect(screen.queryByRole('button', { name: 'Bot 3 instellen' })).not.toBeInTheDocument()
      await user.click(row('Bot 2'))
      expect(button(/^Speelt met: ruit/)).toBeVisible()

      // The last row: the focus goes to the way to add one.
      await user.click(button('Weghalen'))
      expect(add()).toHaveFocus()
      expect(row('Bot')).toBeVisible()
    })

    it('take four bots at most', async () => {
      const user = userEvent.setup()
      render(<ComputerGame />)
      await user.click(button(/^Groot/))
      for (let bots = 1; bots < 4; bots++) await user.click(add())
      expect(row('Bot 4')).toBeVisible()
      expect(add()).toBeDisabled()
      expect(screen.getByText('Vier bots is het meeste.')).toBeVisible()
    })

    it('take as many players as the field does, and keep bots that no longer fit', async () => {
      const user = userEvent.setup()
      render(<ComputerGame />)
      await user.click(add())
      expect(add()).toBeDisabled()
      expect(add()).toHaveAccessibleDescription('Op dit veld kunnen hooguit 3 spelers.')

      await user.click(button(/^Groter/))
      await user.click(add())
      await user.click(add())
      await user.click(button(/^Klassiek/))
      expect(row('Bot 4')).toBeVisible()
      const limit = screen.getByText('Op dit veld kunnen hooguit 3 spelers.')

      // Start starts nothing, and says why.
      await user.click(button('Start'))
      expect(screen.queryByRole('group', { name: 'Speelveld' })).not.toBeInTheDocument()
      expect(limit).toHaveFocus()

      await user.click(row('Bot 4'))
      await user.click(button('Weghalen'))
      await user.click(row('Bot 3'))
      await user.click(button('Weghalen'))
      await user.click(button('Start'))
      expect(screen.getByRole('group', { name: 'Speelveld' })).toBeVisible()
    })

    it('give a bot another shape when you take its shape', async () => {
      const user = userEvent.setup()
      render(<ComputerGame />)
      await user.click(group('Kies je vorm').getByRole('button', { name: 'cirkel' }))
      await user.click(row('Bot'))
      expect(button(/^Speelt met: kruis/)).toBeVisible()
    })

    it('let you choose the shape of a bot, without the shapes that are taken', async () => {
      const user = userEvent.setup()
      render(<ComputerGame />)
      await user.click(button(/^Groter/))
      await user.click(add())
      await user.click(row('Bot 2'))
      await user.click(button(/^Speelt met: vierkant/))
      const theirs = group('Vorm van Bot 2')
      expect(theirs.getByRole('button', { name: 'vierkant' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      expect(theirs.queryByRole('button', { name: /^kruis/ })).not.toBeInTheDocument()
      expect(theirs.queryByRole('button', { name: /^cirkel/ })).not.toBeInTheDocument()
      expect(theirs.getAllByRole('button')).toHaveLength(34)
      await user.click(theirs.getByRole('button', { name: 'hart' }))
      expect(button(/^Speelt met: hart/)).toBeVisible()
    })

    it('keep the character of a bot on a small field, where only its level shows', async () => {
      const user = userEvent.setup()
      render(<ComputerGame />)
      await user.click(button(/^Groter/))
      await user.click(row('Bot'))
      await user.click(button(/^Wildebras/))
      await user.click(button(/^Klassiek/))
      expect(row('Bot')).toHaveAccessibleDescription('Gemiddeld')
      expect(screen.queryByText('Gemiddeld · Wildebras')).not.toBeInTheDocument()
      await user.click(button(/^Groter/))
      expect(button(/^Wildebras/)).toHaveAttribute('aria-pressed', 'true')
    })
  })

  it('asks each bot with its own level and character, in the order of the list', async () => {
    const think = scripted({ circle: [[1, 1]], square: [[1, 2]] })
    const user = userEvent.setup()
    render(<ComputerGame think={think} pause={atOnce} />)
    await user.click(button(/^Groter/))
    await user.click(row('Bot'))
    await user.click(button(/^Moeilijk/))
    await user.click(button(/^Wildebras/))
    await user.click(add())
    await user.click(row('Bot 2'))
    await user.click(button(/^Makkelijk/))
    await user.click(button(/^Verdediger/))
    await user.click(group('Wie begint?').getByRole('button', { name: 'Bot 1' }))
    await user.click(button('Start'))

    expect(await screen.findByText('Jij bent aan de beurt', { exact: false })).toBeVisible()
    expect(
      think.mock.calls.map(([game, player, bot]) => [game.config.players, player, bot]),
    ).toEqual([
      [['circle', 'square', 'cross'], 'circle', { level: 'hard', character: 'wild' }],
      [['circle', 'square', 'cross'], 'square', { level: 'easy', character: 'defender' }],
    ])
    expect(screen.getByText('Bot 1: Moeilijk, Wildebras')).toBeVisible()
    expect(screen.getByText('Bot 2: Makkelijk, Verdediger')).toBeVisible()
  })

  it('has an even-handed bot on the classic field, whatever was chosen before', async () => {
    const think = scripted()
    const user = userEvent.setup()
    render(<ComputerGame think={think} pause={atOnce} />)
    await user.click(button(/^Groter/))
    await user.click(row('Bot'))
    await user.click(button(/^Aanvaller/))
    await user.click(button(/^Klassiek/))
    await user.click(group('Wie begint?').getByRole('button', { name: 'Bot' }))
    await user.click(button('Start'))
    expect(think.mock.calls[0]?.[2]).toEqual({ level: 'medium', character: 'balanced' })
    expect(screen.getByText('Bot: Gemiddeld')).toBeVisible()
  })

  it('takes turns: you, then each bot, saying who thinks and where each played', async () => {
    const bots = waiting()
    const user = userEvent.setup()
    render(<ComputerGame think={bots.think} pause={atOnce} />)
    await user.click(add())
    await user.click(button('Start'))
    expect(status()).toHaveTextContent('Jij begint')
    expect(bots.think).not.toHaveBeenCalled()

    await user.click(cell(1, 1))
    expect(status()).toHaveTextContent('Bot 1 denkt na…')
    // Not your turn: no cell can be played.
    expect(cell(3, 3)).toHaveAttribute('aria-disabled', 'true')

    await bots.answer(2, 2)
    expect(cell(2, 2)).toHaveAccessibleName('Rij 2, kolom 2: cirkel')
    expect(status()).toHaveTextContent('Bot 1 speelde in rij 2, kolom 2. Bot 2 denkt na…')
    expect(cell(3, 3)).toHaveAttribute('aria-disabled', 'true')

    await bots.answer(3, 1)
    expect(cell(3, 1)).toHaveAccessibleName('Rij 3, kolom 1: vierkant')
    expect(status()).toHaveTextContent('Bot 2 speelde in rij 3, kolom 1. Jij bent aan de beurt')
    expect(cell(3, 3)).toHaveAttribute('aria-disabled', 'false')
    expect(bots.think.mock.calls.map(([, player]) => player)).toEqual(['circle', 'square'])
  })

  it('waits the whole pause for the first bot after you, and a short one after a bot', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) })
      render(
        <ComputerGame
          think={scripted({ circle: [[2, 2]], square: [[3, 3]] })}
          // The shortest pause of each: 0.6 seconds on nine cells, and 0.5 after a bot.
          pause={(config, afterBot) => botPause(config, afterBot, 0)}
        />,
      )
      await user.click(add())
      await user.click(button('Start'))
      await user.click(cell(1, 1))
      await act(() => vi.advanceTimersByTimeAsync(550))
      expect(cell(2, 2)).toHaveAccessibleName('Rij 2, kolom 2: leeg')
      await act(() => vi.advanceTimersByTimeAsync(100))
      expect(cell(2, 2)).toHaveAccessibleName('Rij 2, kolom 2: cirkel')
      await act(() => vi.advanceTimersByTimeAsync(400))
      expect(cell(3, 3)).toHaveAccessibleName('Rij 3, kolom 3: leeg')
      await act(() => vi.advanceTimersByTimeAsync(150))
      expect(cell(3, 3)).toHaveAccessibleName('Rij 3, kolom 3: vierkant')
    } finally {
      vi.useRealTimers()
    }
  })

  it('can be won by Bot 2, and lets Bot 1 start the next round', async () => {
    const think = scripted({
      circle: [
        [2, 1],
        [2, 2],
        [3, 2],
        [1, 1],
      ],
      square: [
        [1, 3],
        [2, 3],
        [3, 3],
        [1, 2],
      ],
    })
    const user = userEvent.setup()
    render(<ComputerGame think={think} pause={atOnce} />)
    await user.click(add())
    await user.click(button('Start'))
    for (const [y, x] of [
      [1, 1],
      [1, 2],
      [3, 1],
    ] as const) {
      await screen.findByText('Jij', { exact: false, selector: '.game-status span' })
      await user.click(cell(y, x))
    }
    expect(await screen.findByText('Bot 2 heeft gewonnen!', { exact: false })).toBeVisible()
    expect(status()).toHaveTextContent('Bot 2 speelde in rij 3, kolom 3. Bot 2 heeft gewonnen!')

    await user.click(button('Volledig scherm'))
    expect(
      screen.getAllByText(/./, { selector: '.player span' }).map((name) => name.textContent),
    ).toEqual(['Jij', 'Bot 1', 'Bot 2'])
    await user.click(button('Nog een keer'))
    expect(await screen.findByText('Jij bent aan de beurt', { exact: false })).toBeVisible()
    expect(cell(1, 1)).toHaveAccessibleName('Rij 1, kolom 1: cirkel')
    expect(cell(1, 2)).toHaveAccessibleName('Rij 1, kolom 2: vierkant')
  })

  it('can be won by you', async () => {
    const user = await start(
      scripted({
        circle: [
          [2, 1],
          [2, 2],
          [3, 3],
        ],
      }),
    )
    await user.click(cell(1, 1))
    await user.click(await screen.findByRole('button', { name: 'Rij 1, kolom 2: leeg' }))
    await user.click(await screen.findByRole('button', { name: 'Rij 1, kolom 3: leeg' }))
    expect(status()).toHaveTextContent('Je hebt gewonnen!')
    expect(button('Kijk terug')).toBeVisible()
    expect(button('Bekijk samenvatting')).toBeVisible()
  })

  it('keeps the finished game for the play style of this device, with you as the seat', async () => {
    clearRecordedGames()
    const user = await start(
      scripted({
        circle: [
          [2, 1],
          [2, 2],
          [3, 3],
        ],
      }),
    )
    await user.click(cell(1, 1))
    await user.click(await screen.findByRole('button', { name: 'Rij 1, kolom 2: leeg' }))
    await user.click(await screen.findByRole('button', { name: 'Rij 1, kolom 3: leeg' }))
    expect(getRecordedGames()).toHaveLength(1)
    expect(getRecordedGames()[0]?.seat).toBe('cross')
    clearRecordedGames()
  })

  it('goes back to the choices as they were', async () => {
    const bots = waiting()
    const user = userEvent.setup()
    render(<ComputerGame think={bots.think} pause={atOnce} />)
    await user.click(add())
    await user.click(row('Bot 2'))
    await user.click(button(/^Makkelijk/))
    await user.click(button('Start'))
    for (const x of [1, 2]) {
      await user.click(cell(1, x))
      await bots.answer(2, x)
      await bots.answer(3, x)
    }
    await user.click(cell(1, 3))
    await user.click(button('Andere keuzes'))
    expect(row('Bot 1')).toHaveAccessibleDescription('Gemiddeld')
    expect(row('Bot 2')).toHaveAccessibleDescription('Makkelijk')
  })

  it('plays moves of its own when nobody tells it which', async () => {
    const user = userEvent.setup()
    render(<ComputerGame think={thinkOffThread} pause={atOnce} />)
    await user.click(button('Start'))
    await user.click(cell(2, 2))
    expect(await screen.findByText('Jij bent aan de beurt', { exact: false })).toBeVisible()
    expect(screen.getAllByRole('button', { name: /: cirkel$/ })).toHaveLength(1)
  })

  it.each([
    {
      language: 'en',
      big: /^Big15/,
      row: 'Set up Bot',
      name: /^Builder/,
      hint: 'saves up and strikes late',
    },
    {
      language: 'fy',
      big: /^Grut15/,
      row: 'Bot ynstelle',
      name: /^Bouwer/,
      hint: 'sparret op en slacht let ta',
    },
  ] as const)('offers the builder as a character in $language', async (words) => {
    setLanguage(words.language)
    const user = userEvent.setup()
    render(<ComputerGame think={scripted()} pause={atOnce} />)
    await user.click(button(words.big))
    await user.click(button(words.row))
    const builder = button(words.name)
    expect(builder).toHaveTextContent(words.hint)
    await user.click(builder)
    expect(builder).toHaveAttribute('aria-pressed', 'true')
    expect(dutchLeaks(words.language)).toEqual([])
  })

  describe.each([
    {
      language: 'en',
      title: 'Against a bot',
      classic: /^Classic/,
      big: /^Big15/,
      second: 'Set up Bot 2',
      third: 'Set up Bot 3',
      fourth: 'Set up Bot 4',
      adding: '+ Add a bot',
      remove: 'Remove',
      addedWith: 'Bot 2 added: Medium, Even',
      added: 'Bot 2 added: Medium',
      oneMore: '1 more can join.',
      most: 'Four bots is the most.',
      fieldMax: 'This field takes at most 3 players.',
      cell: (y: number, x: number) => `Row ${y.toString()}, column ${x.toString()}: empty`,
      thinking: 'Bot 1 is thinking…',
      won: 'Bot 2 has won!',
    },
    {
      language: 'fy',
      title: 'Tsjin in bot',
      classic: /^Klassyk/,
      big: /^Grut15/,
      second: 'Bot 2 ynstelle',
      third: 'Bot 3 ynstelle',
      fourth: 'Bot 4 ynstelle',
      adding: '+ Bot derby',
      remove: 'Fuorthelje',
      addedWith: 'Bot 2 derby: Gemiddeld, Gewoan',
      added: 'Bot 2 derby: Gemiddeld',
      oneMore: 'Der kin der noch 1 by.',
      most: 'Fjouwer bots is it measte.',
      fieldMax: 'Op dit fjild kinne op syn meast 3 spilers.',
      cell: (y: number, x: number) => `Rige ${y.toString()}, kolom ${x.toString()}: leech`,
      thinking: 'Bot 1 tinkt nei…',
      won: 'Bot 2 hat wûn!',
    },
  ] as const)('in $language', (words) => {
    it('has no Dutch in the list of bots, its limits or a game that Bot 2 wins', async () => {
      setLanguage(words.language)
      const bots = waiting()
      const user = userEvent.setup()
      render(<ComputerGame think={bots.think} pause={atOnce} />)
      const named = (name: string | RegExp) => screen.getByRole('button', { name })
      expect(screen.getByRole('region', { name: words.title })).toBeVisible()
      expect(named(words.adding)).toHaveAccessibleDescription(words.oneMore)

      // Four bots on the big field, then the classic field that takes only three players.
      await user.click(named(words.big))
      await user.click(named(words.adding))
      expect(screen.getByRole('status')).toHaveTextContent(words.addedWith)
      for (let more = 0; more < 2; more++) await user.click(named(words.adding))
      expect(screen.getByText(words.most)).toBeVisible()
      await user.click(named(words.fourth))
      expect(dutchLeaks(words.language)).toEqual([])
      await user.click(named(words.classic))
      expect(screen.getByText(words.fieldMax)).toBeVisible()
      expect(dutchLeaks(words.language)).toEqual([])
      await user.click(named(words.remove))
      await user.click(named(words.third))
      await user.click(named(words.remove))

      // Two bots on nine cells: the one added says so with its level, and wins down the third column.
      await user.click(named(words.second))
      await user.click(named(words.remove))
      await user.click(named(words.adding))
      expect(screen.getByRole('status')).toHaveTextContent(words.added)
      expect(dutchLeaks(words.language)).toEqual([])
      await user.click(named('Start'))
      await user.click(named(words.cell(1, 1)))
      expect(screen.getByRole('status')).toHaveTextContent(words.thinking)
      await bots.answer(2, 1)
      await bots.answer(1, 3)
      await user.click(named(words.cell(1, 2)))
      await bots.answer(2, 2)
      await bots.answer(2, 3)
      await user.click(named(words.cell(3, 1)))
      await bots.answer(3, 2)
      await bots.answer(3, 3)
      expect(screen.getByRole('status')).toHaveTextContent(words.won)
      expect(dutchLeaks(words.language)).toEqual([])
    })
  })
})

describe('bom en gum against a bot', () => {
  it('uses the tool a bot answers with, and keeps both for a rematch', async () => {
    let turn = 0
    // The bot erases your first mark, and then plays on the second row.
    const think = vi.fn<Thinker>(() => {
      turn += 1
      return Promise.resolve(
        turn === 1 ? { x: 0, y: 0, kind: 'erase' as const } : { x: turn - 2, y: 2 },
      )
    })
    const user = userEvent.setup()
    render(<ComputerGame think={think} pause={atOnce} />)
    await user.click(button(/^Groter/))
    await user.click(button('Aan'))
    await user.click(button('Start'))

    await user.click(cell(1, 1))
    await vi.waitFor(() => {
      expect(cell(1, 1)).toHaveAccessibleName('Rij 1, kolom 1: leeg, net weg: kruis')
    })
    // Five on the second row, while the bot plays on the third.
    for (let x = 1; x <= 5; x++) {
      await vi.waitFor(() => {
        expect(status()).toHaveTextContent(/jij bent aan de beurt|Jij bent aan de beurt/)
      })
      await user.click(cell(2, x))
    }
    await screen.findByRole('button', { name: 'Nog een keer' })

    // The replay shows the bot's eraser turn.
    await user.click(button('Kijk terug'))
    await user.click(button('Een zet verder'))
    await user.click(button('Een zet verder'))
    expect(status()).toHaveTextContent('Zet 2: gum van Cirkel')
    await user.click(button('Terug'))

    await user.click(button('Nog een keer'))
    expect(screen.getByRole('button', { name: /^Bom/ })).toBeInTheDocument()

    // The full screen mode keeps the cards with the tools.
    await user.click(button('Volledig scherm'))
    expect(screen.getByRole('button', { name: 'Bom gebruiken' })).toBeInTheDocument()
  })
})
