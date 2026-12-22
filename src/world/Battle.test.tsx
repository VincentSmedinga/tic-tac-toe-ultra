import { act, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameState } from '../../shared/game/index.ts'
import type { Attack, BattleAnswer } from '../../shared/world-protocol.ts'
import { setLanguage } from '../i18n/store.ts'
import type { BattleOptions } from '../play/LocalPlay.tsx'
import type { WorldApi } from './api.ts'
import { Battle } from './Battle.tsx'
import { afterBattle, viewOf, worldWith } from './testApi.ts'

/**
 * A stand-in for the game screen, with what the battle needs of it: the ways out `LocalPlay` has,
 * a way to end the game, and what stands below a finished game.
 */
vi.mock('../play/LocalPlay.tsx', () => ({
  LocalPlay: ({ battle, onChooseAgain }: { battle: BattleOptions; onChooseAgain: () => void }) => (
    <div>
      <button
        type="button"
        onClick={() => {
          battle.onEnd({ moves: [] } as unknown as GameState)
        }}
      >
        end the game
      </button>
      <button type="button" onClick={battle.onStop}>
        stop
      </button>
      <button type="button" onClick={onChooseAgain}>
        choose again
      </button>
      {battle.end({ replay: () => undefined })}
    </div>
  ),
}))

const attack: Attack = {
  id: 'attack000000001',
  country: 'BEL',
  defender: { country: 'BEL', level: 'easy', character: 'wild' },
  shapes: ['cross', 'circle'],
}

type HandIn = WorldApi['handIn']
type Answer = Awaited<ReturnType<HandIn>>

const failed = (error: 'network' | 'no-battle'): Answer => ({ ok: false, error })
const won = (): Answer => ({
  ok: true,
  value: { world: afterBattle('attacker', 'BEL', ['NLD']) } as BattleAnswer,
})

/** A battle whose hand-in is answered by `handIn`, and what it told the page. */
function fight(handIn: HandIn, extra: Partial<ComponentProps<typeof Battle>> = {}) {
  const page = { stale: vi.fn(), back: vi.fn(), answer: vi.fn() }
  const api = { handIn: vi.fn(handIn) } as unknown as WorldApi
  render(
    <Battle
      view={viewOf(worldWith(['NLD']))}
      attack={attack}
      token="a-token"
      api={api}
      think={() => new Promise(() => undefined)}
      pause={() => 0}
      onAnswer={page.answer}
      onBack={page.back}
      onAgain={() => undefined}
      onStale={page.stale}
      {...extra}
    />,
  )
  return { ...page, api, user: userEvent.setup() }
}

const press = (name: string | RegExp) => screen.getByRole('button', { name })
const WAYS_OUT = ['stop', 'choose again'] as const

beforeEach(() => {
  setLanguage('nl')
})

describe('the ways out of a battle', () => {
  // A lost connection is no better than a refusal: the hand-in may have arrived, with only its answer lost.
  describe.each([
    ['refused', 'no-battle'],
    ['lost', 'network'],
  ] as const)('after a hand-in that was %s', (_, error) => {
    it.each(WAYS_OUT)('asks the page to load the world again (%s)', async (way) => {
      const { user, stale, back } = fight(() => Promise.resolve(failed(error)))
      await user.click(press('end the game'))
      await screen.findByRole('alert')
      await user.click(press(way))
      expect(stale).toHaveBeenCalledOnce()
      expect(back).toHaveBeenCalledOnce()
    })
  })

  it('ask the page to load the world again from the way back on the refusal itself', async () => {
    const { user, stale, back } = fight(() => Promise.resolve(failed('no-battle')))
    await user.click(press('end the game'))
    await user.click(await screen.findByRole('button', { name: 'Terug naar de kaart' }))
    expect(stale).toHaveBeenCalledOnce()
    expect(back).toHaveBeenCalledOnce()
  })

  it('load nothing again once a hand-in that failed has been tried again and has succeeded', async () => {
    const answers = [failed('network'), won()]
    const { user, stale, back, answer } = fight(() => Promise.resolve(answers.shift() ?? won()))
    await user.click(press('end the game'))
    await user.click(await screen.findByRole('button', { name: 'Probeer opnieuw' }))
    await screen.findByRole('heading', { name: 'België is van jou!' })
    expect(answer).toHaveBeenCalledOnce()
    await user.click(press('Terug naar de kaart'))
    expect(stale).not.toHaveBeenCalled()
    expect(back).toHaveBeenCalledOnce()
  })

  it.each(WAYS_OUT)('load nothing again after a hand-in that succeeded (%s)', async (way) => {
    const { user, stale, back } = fight(() => Promise.resolve(won()))
    await user.click(press('end the game'))
    await screen.findByRole('heading', { name: 'België is van jou!' })
    await user.click(press(way))
    expect(stale).not.toHaveBeenCalled()
    expect(back).toHaveBeenCalledOnce()
  })

  it.each(WAYS_OUT)(
    'load nothing again when the game was left before it ended (%s)',
    async (way) => {
      const { user, stale, back, api } = fight(() => Promise.resolve(won()))
      await user.click(press(way))
      expect(api.handIn).not.toHaveBeenCalled()
      expect(stale).not.toHaveBeenCalled()
      expect(back).toHaveBeenCalledOnce()
    },
  )

  it('wait for a hand-in that is still going, and load the world again if it then fails', async () => {
    let finish: (answer: Answer) => void = () => undefined
    const { user, stale, back } = fight(
      () =>
        new Promise<Answer>((resolve) => {
          finish = resolve
        }),
    )
    await user.click(press('end the game'))
    await user.click(press('stop'))
    // Nothing is known yet: the answer may still carry the world.
    expect(stale).not.toHaveBeenCalled()
    expect(back).toHaveBeenCalledOnce()
    await act(async () => {
      finish(failed('network'))
      await Promise.resolve()
    })
    expect(stale).toHaveBeenCalledOnce()
  })

  it('hand the world over when a hand-in that is still going succeeds after the way out', async () => {
    let finish: (answer: Answer) => void = () => undefined
    const { user, stale, answer } = fight(
      () =>
        new Promise<Answer>((resolve) => {
          finish = resolve
        }),
    )
    await user.click(press('end the game'))
    await user.click(press('stop'))
    await act(async () => {
      finish(won())
      await Promise.resolve()
    })
    expect(answer).toHaveBeenCalledOnce()
    expect(stale).not.toHaveBeenCalled()
  })
})

describe.each([
  ['nl', 'Je was te lang weg. Deze aanval telt niet meer.', 'Terug naar de kaart'],
  ['en', 'You were away too long. This attack no longer counts.', 'Back to the map'],
  ['fy', 'Do wiest te lang fuort. Dizze oanfal telt net mear.', 'Werom nei de kaart'],
] as const)('a battle the world dropped, in %s', (language, sentence, toMap) => {
  beforeEach(() => {
    setLanguage(language)
  })

  it('says so instead of the game when the world says it has lapsed', async () => {
    const { user, back, api } = fight(() => Promise.resolve(won()), { lapsed: true })
    const heading = await screen.findByRole('heading', { name: sentence })
    expect(heading).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'end the game' })).toBeNull()
    await user.click(screen.getByRole('button', { name: toMap }))
    expect(back).toHaveBeenCalledOnce()
    expect(api.handIn).not.toHaveBeenCalled()
  })

  it('says it when a hand-in in a world played together is refused', async () => {
    const { user } = fight(() => Promise.resolve(failed('no-battle')), { together: true })
    await user.click(press('end the game'))
    expect(await screen.findByRole('heading', { name: sentence })).toHaveFocus()
  })
})
