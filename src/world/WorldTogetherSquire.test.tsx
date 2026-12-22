import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { mover } from '../../shared/game/index.ts'
import type { World } from '../../shared/world/rules.ts'
import { getToken } from '../online/identity.ts'
import { setLanguage } from '../i18n/store.ts'
import type { Thinker } from '../play/think.ts'
import { fakeWorld, WORLD_ID, worldWith } from './testApi.ts'
import type { FakeWorld } from './testApi.ts'
import { realGeometry } from './testMap.ts'
import { WorldPage } from './WorldPage.tsx'

/**
 * A battle with squires in a world played together, against the real `WorldSession` over its socket
 * and its api (issue #250). You (cross) take Belgium, your squire, against France, which has
 * Luxembourg; somebody else plays in Spain.
 */
function shared(): World {
  const world = worldWith(['NLD', 'BEL'])
  return {
    ...world,
    squires: ['BEL'],
    players: [
      ...world.players,
      { id: '2', shape: 'heart', name: 'Sanne', lives: 3, country: 'ESP' },
    ],
    owners: {
      ...world.owners,
      LUX: { kind: 'bot', country: 'FRA' },
      ESP: { kind: 'player', id: '2' },
    },
  }
}

/** Your side fills the top row from the left, the other side's two bots a row of their own. */
const think: Thinker = (state, side) => {
  const attacking = side === state.config.players[0]
  const y = attacking ? 0 : mover(state)?.helper === true ? 5 : 6
  return Promise.resolve({ x: state.moves.filter((move) => move.y === y).length, y })
}

const cell = (column: number) =>
  screen.getByRole('button', { name: new RegExp(`^Rij 1, kolom ${column.toString()}:`) })

function page(fake: FakeWorld, api = fake.api) {
  return render(
    <WorldPage
      id={WORLD_ID}
      api={api}
      think={think}
      pause={() => 0}
      load={(id) => Promise.resolve(realGeometry(id))}
      createSocket={fake.socket}
    />,
  )
}

/** Your three marks: the five in a row needs your helper's two in between. */
async function winTheBattle(user: ReturnType<typeof userEvent.setup>, fake: FakeWorld) {
  for (const column of [1, 3, 5]) {
    await waitFor(() => {
      expect(cell(column)).toHaveAttribute('aria-disabled', 'false')
    })
    await user.click(cell(column))
  }
  await waitFor(() => {
    expect(fake.world().owners.FRA).toEqual({ kind: 'player', id: '1' })
  })
  expect(screen.getByRole('heading', { name: 'Frankrijk is van jou!' })).toBeVisible()
  expect(screen.queryByText(/De wereld liet deze aanval niet toe/)).toBeNull()
  expect(screen.queryByText(/Je was te lang weg/)).toBeNull()
}

const land = (code: string) => {
  const found = document.querySelector(`path.world-land[data-code="${code}"]`)
  if (!found) throw new Error(`no land for ${code}`)
  return found
}

/** The map is there, with the socket open: the world has been told once. */
async function mapShown() {
  await waitFor(() => {
    expect(document.querySelector('svg.world-map')).not.toBeNull()
  })
}

/** Your strongest squire, Belgium, is chosen to go along. */
async function attackFrance(user: ReturnType<typeof userEvent.setup>) {
  await user.click(land('FRA'))
  await user.click(screen.getByRole('button', { name: 'Val Frankrijk aan' }))
}

const BATTLE = { name: /^Rij 1, kolom 1:/ }

afterEach(() => {
  setLanguage('nl')
  localStorage.clear()
})

describe('a battle with squires in a world played together', () => {
  const world = () => fakeWorld({ world: shared(), token: getToken() })

  it('counts when the socket says the attack before the answer is there', async () => {
    const fake = world()
    let release: () => void = () => undefined
    const answer = new Promise<void>((resolve) => (release = resolve))
    const user = userEvent.setup()
    page(fake, {
      ...fake.api,
      attack: async (...asked) => {
        const given = await fake.api.attack(...asked)
        await answer
        return given
      },
    })
    await mapShown()
    await attackFrance(user)
    await screen.findByRole('button', BATTLE)
    await act(async () => {
      release()
      await answer
    })
    await winTheBattle(user, fake)
  })

  it('counts when the answer is there before the socket says the attack', async () => {
    const fake = world()
    const user = userEvent.setup()
    page(fake)
    await mapShown()
    const release = fake.holdSockets()
    await attackFrance(user)
    await screen.findByRole('button', BATTLE)
    act(release)
    await winTheBattle(user, fake)
  })

  it('counts when the page is loaded again and takes the battle up from the socket', async () => {
    const fake = world()
    const asked = await fake.api.attack(WORLD_ID, getToken(), 'FRA', 'BEL')
    expect(asked.ok).toBe(true)
    const user = userEvent.setup()
    page(fake)
    await screen.findByRole('button', BATTLE)
    await winTheBattle(user, fake)
  })
})
