import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import type { World } from '../../shared/world/rules.ts'
import { getToken } from '../online/identity.ts'
import { setLanguage } from '../i18n/store.ts'
import type { Thinker } from '../play/think.ts'
import { fakeWorld, WORLD_ID, worldWith } from './testApi.ts'
import type { FakeWorld } from './testApi.ts'
import { realGeometry } from './testMap.ts'
import { WorldPage } from './WorldPage.tsx'

/**
 * A battle against a bot that stands in for a player, in a world played together (issue #251): the
 * world drops it once its attacker has been away for ten minutes, and the page says so at once.
 * You (cross) attack Germany, which is Sanne's, who isn't there.
 */
function shared(): World {
  const world = worldWith(['NLD', 'BEL'])
  return {
    ...world,
    players: [
      ...world.players,
      { id: '2', shape: 'heart', name: 'Sanne', lives: 3, country: 'DEU' },
    ],
    owners: { ...world.owners, DEU: { kind: 'player', id: '2' } },
  }
}

const think: Thinker = () => new Promise(() => undefined)

function page(fake: FakeWorld) {
  return render(
    <WorldPage
      id={WORLD_ID}
      api={fake.api}
      think={think}
      pause={() => 0}
      load={(id) => Promise.resolve(realGeometry(id))}
      createSocket={fake.socket}
    />,
  )
}

const land = (code: string) => {
  const found = document.querySelector(`path.world-land[data-code="${code}"]`)
  if (!found) throw new Error(`no land for ${code}`)
  return found
}

/** Sanne is there when you attack; she leaves unanswered, and her bot defends. */
async function attackGermany(
  user: ReturnType<typeof userEvent.setup>,
  button: RegExp,
  world: FakeWorld,
) {
  const leave = world.connect('2')
  await waitFor(() => {
    expect(document.querySelector('svg.world-map')).not.toBeNull()
  })
  await user.click(land('DEU'))
  await user.click(await screen.findByRole('button', { name: button }))
  await waitFor(() => {
    expect(world.calls).toContain('attack:DEU')
  })
  act(leave)
}

const SENTENCES = {
  nl: [
    'Val Duitsland aan',
    'Je was te lang weg. Deze aanval telt niet meer.',
    'Terug naar de kaart',
  ],
  en: [
    'Attack Germany',
    'You were away too long. This attack no longer counts.',
    'Back to the map',
  ],
  fy: [
    'Fal Dútslân oan',
    'Do wiest te lang fuort. Dizze oanfal telt net mear.',
    'Werom nei de kaart',
  ],
} as const

afterEach(() => {
  setLanguage('nl')
  localStorage.clear()
})

describe.each(Object.entries(SENTENCES))('a battle the world dropped, in %s', (language, texts) => {
  const [attack, sentence, toMap] = texts
  const fake = () => fakeWorld({ world: shared(), token: getToken() })

  it('says so at once, takes the focus and leads back to the map', async () => {
    setLanguage(language as 'nl' | 'en' | 'fy')
    const world = fake()
    const user = userEvent.setup()
    page(world)
    await attackGermany(user, new RegExp(`^${attack}`), world)
    await screen.findByRole('button', { name: /^(Rij|Row|Rige) 1, (kolom|column) 1:/ })
    act(() => {
      world.dropBattles()
    })
    const heading = await screen.findByRole('heading', { name: sentence })
    expect(heading).toHaveFocus()
    expect(heading.closest('[role="status"]')).not.toBeNull()
    // No move can be made any more.
    expect(
      screen.queryByRole('button', { name: /^(Rij|Row|Rige) 1, (kolom|column) 1:/ }),
    ).toBeNull()
    await user.click(screen.getByRole('button', { name: toMap }))
    await waitFor(() => {
      expect(document.querySelector('svg.world-map')).not.toBeNull()
    })
    expect(screen.queryByText(sentence)).toBeNull()
  })
})

describe('a battle the world dropped, in Dutch', () => {
  const fake = () => fakeWorld({ world: shared(), token: getToken() })

  it('shows the end of a world that ended meanwhile, not the sentence', async () => {
    const world = fake()
    const user = userEvent.setup()
    page(world)
    await attackGermany(user, /^Val Duitsland aan/, world)
    await screen.findByRole('button', { name: /^(Rij|Row|Rige) 1, (kolom|column) 1:/ })
    act(() => {
      world.dropBattles({ ended: true })
    })
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: /^(Rij|Row|Rige) 1, (kolom|column) 1:/ }),
      ).toBeNull()
    })
    expect(screen.queryByText(/Je was te lang weg/)).toBeNull()
  })
})

/**
 * Which state counts as newer than a battle (`socket.connection`): the sockets of the page are
 * wrapped, so that a test holds back what a connection says and hands it over when it likes.
 */
describe('a battle that begins around a reconnect', () => {
  interface Wrapped {
    socket: WebSocket
    /** What the world said on it, in order, while it was muted. */
    held: string[]
    muted: boolean
    deliver: (data: string) => void
  }
  function wrapped(world: FakeWorld) {
    const all: Wrapped[] = []
    let muteNext = false
    const createSocket = (id: string) => {
      const socket = world.socket(id)
      let handler: ((event: MessageEvent) => void) | null = null
      const one: Wrapped = {
        socket,
        held: [],
        muted: muteNext,
        deliver: (data) => handler?.(new MessageEvent('message', { data })),
      }
      Object.defineProperty(socket, 'onmessage', {
        get: () => (event: MessageEvent) => {
          if (one.muted) one.held.push(String(event.data))
          else handler?.(event)
        },
        set: (next: (event: MessageEvent) => void) => {
          handler = next
        },
      })
      all.push(one)
      return socket
    }
    return {
      all,
      createSocket,
      muteNext: () => {
        muteNext = true
      },
    }
  }

  function render251(world: FakeWorld, createSocket: (id: string) => WebSocket) {
    return render(
      <WorldPage
        id={WORLD_ID}
        api={world.api}
        think={think}
        pause={() => 0}
        load={(id) => Promise.resolve(realGeometry(id))}
        createSocket={createSocket}
      />,
    )
  }

  /** The connection is lost and made again, as when the phone wakes up. */
  async function reconnect(first: Wrapped, count: number, all: Wrapped[]) {
    act(() => {
      first.socket.onclose?.(new CloseEvent('close'))
    })
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await waitFor(() => {
      expect(all).toHaveLength(count)
    })
  }

  const connection = (all: Wrapped[], index: number) => {
    const found = all[index]
    if (!found) throw new Error(`no connection ${String(index)}`)
    return found
  }

  const CELL = /^Rij 1, kolom 1:/

  async function attackFrance(user: ReturnType<typeof userEvent.setup>) {
    await waitFor(() => {
      expect(document.querySelector('svg.world-map')).not.toBeNull()
    })
    await user.click(land('FRA'))
    await user.click(await screen.findByRole('button', { name: /^Val Frankrijk aan/ }))
    await screen.findByRole('button', { name: CELL })
  }

  afterEach(() => {
    setLanguage('nl')
  })

  it('goes on when the first state of a connection that was being made says nothing of it', async () => {
    const world = fakeWorld({ world: shared(), token: getToken() })
    const { all, createSocket, muteNext } = wrapped(world)
    const user = userEvent.setup()
    render251(world, createSocket)
    await waitFor(() => {
      expect(document.querySelector('svg.world-map')).not.toBeNull()
    })
    // The second connection is being made, and its first state was built before the attack.
    muteNext()
    await reconnect(connection(all, 0), 2, all)
    await waitFor(() => {
      expect(connection(all, 1).held.length).toBeGreaterThan(0)
    })
    const before = connection(all, 1).held[0] ?? ''
    await attackFrance(user)
    act(() => {
      connection(all, 1).deliver(before)
    })
    expect(screen.queryByText(/Je was te lang weg/)).toBeNull()
    expect(screen.getByRole('button', { name: CELL })).toBeVisible()
  })

  it('says it when a connection made after the battle began says the world dropped it', async () => {
    const world = fakeWorld({ world: shared(), token: getToken() })
    const { all, createSocket } = wrapped(world)
    const user = userEvent.setup()
    render251(world, createSocket)
    await waitFor(() => {
      expect(document.querySelector('svg.world-map')).not.toBeNull()
    })
    // The page hears nothing of the attack on the first connection.
    connection(all, 0).muted = true
    await attackFrance(user)
    // The world has another attack of yours meanwhile, and a connection made later says so.
    const other = await world.api.attack(WORLD_ID, getToken(), 'LUX', null)
    expect(other.ok).toBe(true)
    await reconnect(connection(all, 0), 2, all)
    await screen.findByRole('heading', { name: /Je was te lang weg/ })
  })
})
