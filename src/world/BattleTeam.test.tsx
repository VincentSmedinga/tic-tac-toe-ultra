import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mover } from '../../shared/game/index.ts'
import type { Cell } from '../../shared/game/index.ts'
import type { Attack } from '../../shared/world-protocol.ts'
import type { World } from '../../shared/world/rules.ts'
import { DICTIONARIES } from '../i18n/dictionaries.ts'
import type { LanguageId } from '../i18n/language.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import type { Thinker } from '../play/think.ts'
import { Battle } from './Battle.tsx'
import { fakeWorld, WORLD_ID, worldWith } from './testApi.ts'
import type { FakeWorld } from './testApi.ts'

/**
 * A battle against France in a world with squires, against the real `WorldSession`: you (cross,
 * from the Netherlands) took Belgium and named it your squire, and France (a bot country) has
 * Luxembourg, which it took from somebody and which is its squire.
 */
const TOKEN = 'the-token-of-the-player'
const LANGUAGES: readonly LanguageId[] = ['nl', 'en', 'fy']

const text = (language: LanguageId, key: string, values: Record<string, string> = {}) =>
  Object.entries(values).reduce(
    (said, [name, value]) => said.replaceAll(`{${name}}`, value),
    (DICTIONARIES[language] as Record<string, string>)[key] ?? key,
  )
const country = (language: LanguageId, code: string) => text(language, `world.country.${code}`)

function squired(frances = true): World {
  const world = worldWith(['NLD', 'BEL'])
  return {
    ...world,
    squires: ['BEL'],
    // France has a squire of its own, or none: then only you have a helper.
    owners: frances ? { ...world.owners, LUX: { kind: 'bot', country: 'FRA' } } : world.owners,
  }
}

type Cells = readonly (readonly [number, number])[]

/**
 * Bots that play from a list per seat (row and column from 1), and remember in which order the
 * seats were asked: `A` the attacker, `D` the defender, a `+` after it for the helper.
 */
function seats(lists: { A?: Cells; 'A+'?: Cells; D?: Cells; 'D+'?: Cells }) {
  const left = {
    A: [...(lists.A ?? [])],
    'A+': [...(lists['A+'] ?? [])],
    D: [...(lists.D ?? [])],
    'D+': [...(lists['D+'] ?? [])],
  }
  const asked: { seat: string; level: string; character: string }[] = []
  const think: Thinker = (state, side, bot) => {
    const seat = mover(state)
    const name = `${side === state.config.players[0] ? 'A' : 'D'}${seat?.helper ? '+' : ''}`
    asked.push({ seat: name, level: bot.level, character: bot.character })
    const next = left[name as keyof typeof left].shift()
    const cell: Cell | null = next ? { y: next[0] - 1, x: next[1] - 1 } : null
    return Promise.resolve(cell)
  }
  return { think, asked }
}

const cell = (y: number, x: number) =>
  screen.getByRole('button', {
    name: new RegExp(`^(Rij|Row|Rige) ${y.toString()}, (kolom|column) ${x.toString()}:`),
  })

/** A battle on France with these helpers, from the attack the real server gives. */
async function begin(
  language: LanguageId,
  helper: string | null,
  think: Thinker,
  fake: FakeWorld = fakeWorld({ world: squired(), token: TOKEN }),
) {
  setLanguage(language)
  const asked = await fake.api.attack(WORLD_ID, TOKEN, 'FRA', helper)
  if (!asked.ok || 'challenge' in asked.value) throw new Error('the attack was not given')
  const attack: Attack = asked.value
  const seen = await fake.api.getWorld(WORLD_ID, TOKEN)
  if (!seen.ok) throw new Error('the world was not given')
  const page = { answer: vi.fn(), back: vi.fn(), stale: vi.fn() }
  const user = userEvent.setup()
  render(
    <Battle
      view={seen.value}
      attack={attack}
      token={TOKEN}
      api={fake.api}
      think={think}
      pause={() => 0}
      onAnswer={page.answer}
      onBack={page.back}
      onAgain={() => undefined}
      onStale={page.stale}
    />,
  )
  return { user, attack, fake, ...page }
}

/** You play these cells, the bots theirs after each of yours. */
async function play(user: ReturnType<typeof userEvent.setup>, mine: Cells) {
  for (const [y, x] of mine) {
    // The bots (and the helpers) answer one after the other; a cell can be played when it is your turn.
    await waitFor(() => {
      expect(cell(y, x)).toHaveAttribute('aria-disabled', 'false')
    })
    await user.click(cell(y, x))
  }
}

afterEach(() => {
  setLanguage('nl')
})

describe.each(LANGUAGES)('a battle with squires in %s', (language) => {
  it('has two sides, each a group named after its leader and its helper, with the lives on you only', async () => {
    await begin(language, 'BEL', seats({}).think)
    const you = text(language, 'computer.you')
    const mine = screen.getByRole('group', {
      name: text(language, 'world.battle.side', { leader: you, helper: country(language, 'BEL') }),
    })
    const theirs = screen.getByRole('group', {
      name: text(language, 'world.battle.side', {
        leader: country(language, 'FRA'),
        helper: country(language, 'LUX'),
      }),
    })
    expect(within(mine).getAllByText(country(language, 'BEL'))).not.toHaveLength(0)
    expect(within(mine).getByRole('img', { name: /3/ })).toBeVisible()
    // The hearts are the leader's: the helper's chip and the other side have none.
    expect(within(theirs).queryByRole('img', { name: /3/ })).toBeNull()
    expect(screen.getAllByRole('img', { name: /3/ })).toHaveLength(1)
    // You begin, so your side is the one to move; the other is not.
    expect(mine).toHaveAttribute('aria-current', 'true')
    expect(theirs).not.toHaveAttribute('aria-current')
    expect(dutchLeaks(language)).toEqual([])
  })

  it('plays attacker, defender, attacker’s helper, defender’s helper, with the level of each country', async () => {
    const bots = seats({ D: [[7, 1]], 'A+': [[1, 2]], 'D+': [[7, 2]] })
    const { user, attack } = await begin(language, 'BEL', bots.think)
    await play(user, [[1, 1]])
    // The bots answer one after the other, and then it is your turn again.
    await waitFor(() => {
      expect(bots.asked).toHaveLength(3)
    })
    expect(bots.asked.map(({ seat }) => seat)).toEqual(['D', 'A+', 'D+'])
    expect(attack.helpers?.attacker?.country).toBe('BEL')
    expect(attack.helpers?.defender?.country).toBe('LUX')
    expect(bots.asked[1]).toMatchObject({
      level: attack.helpers?.attacker?.level,
      character: attack.helpers?.attacker?.character,
    })
    expect(bots.asked[2]).toMatchObject({
      level: attack.helpers?.defender?.level,
      character: attack.helpers?.defender?.character,
    })
    // The cells say who played, a leader's no more than ever.
    expect(cell(1, 1)).toHaveAccessibleName(/^(Rij|Row|Rige) 1, (kolom|column) 1: [^,]+$/)
    expect(cell(1, 2)).toHaveAccessibleName(
      text(language, 'board.cellSquireYours', {
        row: '1',
        column: '2',
        content: text(language, 'shape.cross'),
        name: country(language, 'BEL'),
      }),
    )
    expect(cell(7, 2)).toHaveAccessibleName(
      text(language, 'board.cellSquire', {
        row: '7',
        column: '2',
        content: text(language, 'shape.circle'),
        name: country(language, 'LUX'),
        leader: country(language, 'FRA'),
      }),
    )
    expect(cell(1, 2)).toHaveAttribute('data-helper')
    expect(cell(7, 2)).toHaveAttribute('data-helper')
    expect(cell(1, 1)).not.toHaveAttribute('data-helper')
    expect(cell(7, 1)).not.toHaveAttribute('data-helper')
  })

  it('moves the turn from side to side, and says by name who thinks', async () => {
    let release: (cell: Cell) => void = () => undefined
    const held: Thinker = () =>
      new Promise<Cell | null>((resolve) => {
        release = resolve
      })
    const { user } = await begin(language, 'BEL', held)
    await user.click(cell(1, 1))
    const theirs = screen.getByRole('group', {
      name: text(language, 'world.battle.side', {
        leader: country(language, 'FRA'),
        helper: country(language, 'LUX'),
      }),
    })
    expect(theirs).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('status')).toHaveTextContent(
      text(language, 'computer.thinking', { name: country(language, 'FRA') }),
    )
    await act(async () => {
      release({ x: 0, y: 6 })
      await new Promise((resolve) => setTimeout(resolve, 5))
    })
    // Now it is your helper's turn, a bot.
    expect(screen.getByRole('status')).toHaveTextContent(
      text(language, 'computer.thinking', { name: country(language, 'BEL') }),
    )
  })

  it('wins with a line of your marks and your helper’s together, and names the helper that made it', async () => {
    // Your marks and Belgium's alternate in the first row; Belgium places the fifth.
    const bots = seats({
      D: [
        [7, 1],
        [7, 3],
        [7, 5],
      ],
      'A+': [
        [1, 2],
        [3, 3],
        [1, 4],
      ],
      'D+': [
        [7, 2],
        [6, 6],
        [6, 1],
      ],
    })
    const { user, fake, answer } = await begin(language, 'BEL', bots.think)
    await play(user, [
      [1, 1],
      [1, 3],
      [1, 5],
    ])
    const won = await screen.findByRole('heading', {
      name: text(language, 'world.result.won', { country: country(language, 'FRA') }),
    })
    expect(won).toBeVisible()
    expect(
      screen.getByText(
        text(language, 'world.result.helperLine', {
          country: country(language, 'BEL'),
          row: text(language, 'field.inARow.5'),
        }),
      ),
    ).toBeVisible()
    // The world accepted the flags of the helpers' moves, and a win is a win for you.
    expect(answer).toHaveBeenCalledOnce()
    expect(fake.world().owners.FRA).toEqual({ kind: 'player', id: '1' })
    expect(dutchLeaks(language)).toEqual([])
  })

  it('loses with a line of the other side’s marks, says who made it, and that your helper loses nothing', async () => {
    const bots = seats({
      'A+': [
        [1, 5],
        [3, 3],
        [3, 5],
      ],
      D: [
        [7, 1],
        [7, 3],
        [7, 5],
      ],
      'D+': [
        [7, 2],
        [6, 6],
        [7, 4],
      ],
    })
    const { user, fake } = await begin(language, 'BEL', bots.think)
    await play(user, [
      [1, 1],
      [1, 3],
      [3, 1],
    ])
    expect(
      await screen.findByText(
        text(language, 'world.result.lost', { country: country(language, 'FRA') }),
        { exact: false },
      ),
    ).toBeVisible()
    expect(
      screen.getByText(
        text(language, 'world.result.helperLine', {
          country: country(language, 'LUX'),
          row: text(language, 'field.inARow.5'),
        }),
      ),
    ).toBeVisible()
    expect(
      screen.getByText(
        text(language, 'world.result.helperKeeps', { country: country(language, 'BEL') }),
      ),
    ).toBeVisible()
    // Only you lose a life, and no country: Belgium is still yours.
    expect(fake.world().players[0]?.lives).toBe(2)
    expect(fake.world().owners.BEL).toEqual({ kind: 'player', id: '1' })
    expect(dutchLeaks(language)).toEqual([])
  })
})

/** The bots play the cells of a helped game that you win with your helper's mark. */
const winning = () =>
  seats({
    D: [
      [7, 1],
      [7, 3],
      [7, 5],
    ],
    'A+': [
      [1, 2],
      [3, 3],
      [1, 4],
    ],
    'D+': [
      [7, 2],
      [6, 6],
      [6, 1],
    ],
  })
const MINE_WINNING = [
  [1, 1],
  [1, 3],
  [1, 5],
] as const

describe('handing in a battle with squires', () => {
  it('keeps the moves with their flags when the connection is lost, and hands in the same game again', async () => {
    const fake = fakeWorld({ world: squired(), token: TOKEN })
    fake.failNext('handIn', 'network')
    const { user, answer } = await begin('en', 'BEL', winning().think, fake)
    await play(user, MINE_WINNING)
    await user.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'France is yours!' })).toBeVisible()
    expect(answer).toHaveBeenCalledOnce()
    expect(fake.world().owners.FRA).toEqual({ kind: 'player', id: '1' })
  })

  it('is refused the second time when the first reached the world and only its answer was lost, and asks for the world again', async () => {
    const fake = fakeWorld({ world: squired(), token: TOKEN })
    const real = fake.api.handIn
    let lost = false
    const api: FakeWorld['api'] = {
      ...fake.api,
      handIn: async (...given) => {
        const handed = await real(...given)
        if (lost) return handed
        lost = true
        return { ok: false, error: 'network' }
      },
    }
    const { user, stale } = await begin('fy', 'BEL', winning().think, { ...fake, api })
    await play(user, MINE_WINNING)
    await user.click(await screen.findByRole('button', { name: text('fy', 'world.retry') }))
    // The world has the game already: the second hand-in is refused, in words, with the way back.
    await user.click(await screen.findByRole('button', { name: text('fy', 'world.result.toMap') }))
    expect(stale).toHaveBeenCalled()
    expect(fake.world().owners.FRA).toEqual({ kind: 'player', id: '1' })
  })
})

describe('a battle with a helper on your side only', () => {
  it('plays attacker, defender, attacker’s helper, defender, and blocks you while your helper is to move', async () => {
    const fake = fakeWorld({ world: squired(false), token: TOKEN })
    const asked: string[] = []
    const left: [number, number][] = [
      [7, 1],
      [7, 2],
    ]
    let release: () => void = () => undefined
    const think: Thinker = (state, side) => {
      const seat = mover(state)
      const mine = side === state.config.players[0]
      asked.push(`${mine ? 'A' : 'D'}${seat?.helper ? '+' : ''}`)
      if (mine) {
        // Your helper takes its time, so the board can be looked at while it is its seat.
        return new Promise<Cell | null>((resolve) => {
          release = () => {
            resolve({ y: 0, x: 1 })
          }
        })
      }
      const next = left.shift()
      return Promise.resolve(next ? { y: next[0] - 1, x: next[1] - 1 } : null)
    }
    const { user, attack } = await begin('nl', 'BEL', think, fake)
    expect(attack.helpers).toEqual({
      attacker: expect.objectContaining({ country: 'BEL' }) as unknown,
      defender: null,
    })
    await play(user, [[1, 1]])
    await waitFor(() => {
      expect(asked).toEqual(['D', 'A+'])
    })
    // Your side is the one to move, but its seat is the helper's, a bot's: nothing can be played.
    expect(cell(1, 3)).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('België denkt na…')
    expect(screen.getByRole('group', { name: 'Jij + België' })).toHaveAttribute(
      'aria-current',
      'true',
    )
    await act(async () => {
      release()
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(cell(1, 3)).toHaveAttribute('aria-disabled', 'false')
    })
    // Then the defender, alone on its side, and your own turn again.
    expect(asked).toEqual(['D', 'A+', 'D'])
    expect(cell(1, 2)).toHaveAccessibleName('Rij 1, kolom 2: kruis, België, schildknaap van jou')
    expect(screen.getByRole('group', { name: 'Frankrijk' })).toBeVisible()
  })
})

describe('a battle with a helper on the defender’s side only', () => {
  it('plays attacker, defender, attacker, defender’s helper, and shows one group with a helper', async () => {
    const bots = seats({ D: [[7, 1]], 'D+': [[7, 2]] })
    const { user, attack } = await begin('nl', null, bots.think)
    expect(attack.helpers?.attacker).toBeNull()
    expect(attack.helpers?.defender?.country).toBe('LUX')
    await play(user, [
      [1, 1],
      [1, 3],
    ])
    await waitFor(() => {
      expect(bots.asked).toHaveLength(2)
    })
    expect(bots.asked.map(({ seat }) => seat)).toEqual(['D', 'D+'])
    // Your side has no helper: its group is named after you alone.
    expect(screen.getByRole('group', { name: 'Jij' })).toBeVisible()
    expect(screen.getByRole('group', { name: 'Frankrijk + Luxemburg' })).toBeVisible()
  })
})

describe('a battle without helpers', () => {
  it('shows no groups and no dots, as before', async () => {
    const lonely = fakeWorld({ world: worldWith(['NLD', 'BEL']), token: TOKEN })
    const bots = seats({ D: [[7, 1]] })
    const { user, attack } = await begin('nl', null, bots.think, lonely)
    expect(attack.helpers).toBeUndefined()
    expect(screen.queryByRole('group', { name: /\+/ })).toBeNull()
    await play(user, [[1, 1]])
    expect(bots.asked.map(({ seat }) => seat)).toEqual(['D'])
    expect(document.querySelector('[data-helper]')).toBeNull()
  })
})

/** Looking back at a helped battle straight after it, where one side is yours. */
describe.each(LANGUAGES)('"Kijk terug" after a battle with squires in %s', (language) => {
  it('replays it with both sides, and says who made each move', async () => {
    const bots = winning()
    const { user } = await begin(language, 'BEL', bots.think)
    await play(user, MINE_WINNING)
    await user.click(
      await screen.findByRole('button', { name: text(language, 'world.result.replay') }),
    )
    const you = text(language, 'computer.you')
    const side = (leader: string, helper: string) =>
      screen.getByRole('group', {
        name: text(language, 'world.battle.side', { leader, helper }),
      })
    expect(side(you, country(language, 'BEL'))).toBeVisible()
    expect(side(country(language, 'FRA'), country(language, 'LUX'))).toBeVisible()

    await user.click(screen.getByRole('button', { name: text(language, 'replay.last') }))
    const status = () => screen.getByRole('status')
    expect(status()).toHaveTextContent(text(language, 'status.youWon'))
    const said = (step: string, name: string, row: string, column: string) =>
      text(language, 'replay.moveBy', {
        step,
        name,
        shape: text(language, 'shape.cross'),
        row,
        column,
      })
    // Belgium placed the fifth mark, the eleventh move of the game.
    expect(status()).toHaveTextContent(said('11', country(language, 'BEL'), '1', '4'))
    expect(cell(1, 4)).toHaveAccessibleName(
      text(language, 'board.cellSquireYours', {
        row: '1',
        column: '4',
        content: text(language, 'shape.cross'),
        name: country(language, 'BEL'),
      }),
    )
    expect(cell(1, 4)).toHaveAttribute('data-helper')
    await user.click(screen.getByRole('button', { name: text(language, 'replay.back') }))
    await user.click(screen.getByRole('button', { name: text(language, 'replay.back') }))
    expect(status()).toHaveTextContent(said('9', you, '1', '5'))
    expect(cell(1, 5)).not.toHaveAttribute('data-helper')
    expect(dutchLeaks(language)).toEqual([])
  })
})
