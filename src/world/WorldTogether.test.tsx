import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ServerMessage, StateMessage } from '../../shared/protocol.ts'
import { roomConfig } from '../../shared/room.ts'
import type { Attack, Challenge, WorldState, WorldView } from '../../shared/world-protocol.ts'
import { setLanguage, textFor } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import type { RoomDeps } from '../online/useRoom.ts'
import type { WorldApi } from './api.ts'
import { countryName } from './countryNames.ts'
import { SANNE, TIES, togetherView, WORLD_ID, YOU } from './testApi.ts'
import { realGeometry } from './testMap.ts'
import { WorldPage } from './WorldPage.tsx'

const load = () => Promise.resolve(realGeometry())

/** Enough of a WebSocket for the page, which the test drives by hand. */
class FakeSocket {
  readyState = 0
  readonly sent: unknown[] = []
  onopen: (() => void) | null = null
  onmessage: ((event: { data: unknown }) => void) | null = null
  onclose: ((event: { code: number }) => void) | null = null
  send(data: string) {
    this.sent.push(JSON.parse(data))
  }
  close() {
    this.readyState = 3
  }
  open() {
    this.readyState = 1
    act(() => this.onopen?.())
  }
  receive(message: WorldState | ServerMessage) {
    act(() => this.onmessage?.({ data: JSON.stringify(message) }))
  }
  drop() {
    this.readyState = 3
    act(() => this.onclose?.({ code: 1006 }))
  }
}

const CHALLENGE: Challenge = {
  id: 'attack0000000001',
  country: 'BEL',
  attacker: SANNE,
  defender: YOU,
  until: Date.UTC(2026, 11, 1, 12, 1),
}

/** What the world says over its socket: everybody is there unless `there` says otherwise. */
function told(view: WorldView, more: Partial<Omit<WorldState, 'type' | 'world'>> = {}): WorldState {
  return { type: 'state', world: view, there: [YOU, SANNE, TIES], challenges: [], ...more }
}

/** The page of a world three people play, with its socket open and the world told once. */
async function opened(
  first: Partial<Omit<WorldState, 'type' | 'world'>> = {},
  view = togetherView(),
) {
  const sockets: FakeSocket[] = []
  const rooms: FakeSocket[] = []
  const attack = vi.fn<WorldApi['attack']>(() =>
    Promise.resolve({
      ok: true,
      value: { challenge: { ...CHALLENGE, attacker: YOU, defender: SANNE, country: 'FRA' } },
    }),
  )
  const nameSquire = vi.fn<WorldApi['nameSquire']>(() =>
    Promise.resolve({ ok: false, error: 'network' }),
  )
  const api: WorldApi = {
    createWorld: () => Promise.resolve({ ok: false, error: 'network' }),
    getWorld: () => Promise.resolve({ ok: true, value: view }),
    attack,
    nameSquire,
    handIn: () => Promise.resolve({ ok: false, error: 'network' }),
  }
  const roomDeps: RoomDeps = {
    api: { createRoom: () => Promise.resolve('BCDF'), roomExists: () => Promise.resolve(true) },
    createSocket: () => {
      const socket = new FakeSocket()
      rooms.push(socket)
      return socket as unknown as WebSocket
    },
  }
  const user = userEvent.setup()
  render(
    <WorldPage
      id={WORLD_ID}
      api={api}
      load={load}
      roomDeps={roomDeps}
      createSocket={() => {
        const socket = new FakeSocket()
        sockets.push(socket)
        return socket as unknown as WebSocket
      }}
    />,
  )
  const socket = await vi.waitFor(() => {
    const found = sockets[0]
    if (!found) throw new Error('no socket yet')
    return found
  })
  socket.open()
  socket.receive(told(view, first))
  await waitFor(() => {
    expect(document.querySelector('svg.world-map')).not.toBeNull()
  })
  return { user, socket, sockets, rooms, attack, nameSquire, view }
}

const land = (code: string) => {
  const found = document.querySelector(`path.world-land[data-code="${code}"]`)
  if (!found) throw new Error(`no land for ${code}`)
  return found
}

/** The room of the battle for Belgium, in which Sanne (circle) attacks and you (cross) defend. */
function duelRoom(moves: StateMessage['moves'], lost?: string): StateMessage {
  const field = { width: 7, height: 7, winLength: 5 }
  const config = roomConfig(0, ['circle', 'cross'], field)
  return {
    type: 'state',
    code: 'BCDF',
    you: 'O',
    field,
    seats: 2,
    round: 0,
    players: [
      { id: 'X', name: 'Sanne', shape: 'circle', connected: true },
      { id: 'O', name: 'Anna', shape: 'cross', connected: true },
    ],
    config: { ...config, players: [...config.players] },
    moves,
    world: WORLD_ID,
    ...(lost === undefined ? {} : { lost }),
  }
}

/** Sanne never gets five in a row, and you get them on the first column. */
const YOU_WIN: StateMessage['moves'] = (
  [
    [6, 0],
    [0, 0],
    [6, 2],
    [0, 1],
    [6, 4],
    [0, 2],
    [6, 6],
    [0, 3],
    [4, 0],
    [0, 4],
  ] as const
).map(([x, y], index) => ({ player: index % 2 === 0 ? 'circle' : 'cross', x, y }))

beforeEach(() => {
  setLanguage('nl')
})

afterEach(() => {
  window.localStorage.clear()
  setLanguage('nl')
})

describe.each([
  {
    language: 'nl',
    title: 'Wereld met 3',
    counts: ['Jij: 3 landen', 'Sanne: 1 land', 'Ties: 1 land'],
    presence: 'Sanne is er. De landen van Ties zijn op slot.',
    everybody: 'Sanne en Ties zijn er.',
    challenge: 'Sanne valt België aan!',
    bot: 'Doe je niets, dan verdedigt over een minuut een bot voor je (Makkelijk).',
    defend: 'Verdedig België',
    battle: 'Aanval op België',
    held: 'Je houdt België!',
    toMap: 'Terug naar de kaart',
    conquered: 'Sanne verovert België.',
    attackFrance: 'Val Frankrijk aan',
    deciding: 'Sanne beslist…',
    wait: 'Je kunt nu even niet aanvallen.',
    standIn: 'Aanval op Frankrijk',
    busy: 'Ties speelt nu tegen Polen. Wacht tot dat potje klaar is.',
    attackPoland: 'Val Polen aan',
    lockedTitle: 'Tsjechië, van Ties',
    locked: 'Ties is er niet. De landen van Ties zijn op slot tot Ties terug is.',
    lost: 'Even geen verbinding. We proberen het opnieuw…',
    away: 'Sanne was te lang weg. Het potje is voorbij.',
  },
  {
    language: 'en',
    title: 'World with 3',
    counts: ['You: 3 countries', 'Sanne: 1 country', 'Ties: 1 country'],
    presence: 'Sanne is here. The countries of Ties are locked.',
    everybody: 'Sanne and Ties are here.',
    challenge: 'Sanne attacks Belgium!',
    bot: 'If you do nothing, a bot will defend for you in a minute (Easy).',
    defend: 'Defend Belgium',
    battle: 'Attack on Belgium',
    held: 'You keep Belgium!',
    toMap: 'Back to the map',
    conquered: 'Sanne conquers Belgium.',
    attackFrance: 'Attack France',
    deciding: 'Sanne is deciding…',
    wait: 'You can’t attack just now.',
    standIn: 'Attack on France',
    busy: 'Ties is playing against Poland right now. Wait until that game is over.',
    attackPoland: 'Attack Poland',
    lockedTitle: 'Czechia, Ties’s',
    locked: 'Ties isn’t here. The countries of Ties are locked until Ties is back.',
    lost: 'No connection right now. We’re trying again…',
    away: 'Sanne was away for too long. The game is over.',
  },
  {
    language: 'fy',
    title: 'Wrâld mei 3',
    counts: ['Do: 3 lannen', 'Sanne: 1 lân', 'Ties: 1 lân'],
    presence: 'Sanne is der. De lannen fan Ties sitte op slot.',
    everybody: 'Sanne en Ties binne der.',
    challenge: 'Sanne falt België oan!',
    bot: 'Dochst neat, dan ferdigenet oer in minút in bot foar dy (Maklik).',
    defend: 'Ferdigenje België',
    battle: 'Oanfal op België',
    held: 'Do hâldst België!',
    toMap: 'Werom nei de kaart',
    conquered: 'Sanne ferovert België.',
    attackFrance: 'Fal Frankryk oan',
    deciding: 'Sanne beslút…',
    wait: 'Do kinst no even net oanfalle.',
    standIn: 'Oanfal op Frankryk',
    busy: 'Ties spilet no tsjin Poalen. Wachtsje oant dat spultsje klear is.',
    attackPoland: 'Fal Poalen oan',
    lockedTitle: 'Tsjechië, fan Ties',
    locked: 'Ties is der net. De lannen fan Ties sitte op slot oant Ties werom is.',
    lost: 'Even gjin ferbining. Wy besykje it op ’e nij…',
    away: 'Sanne wie te lang fuort. It spultsje is foarby.',
  },
] as const)('a world together in $language', (text) => {
  const { language } = text

  it('joins with the token, and says who has how many countries and who is there', async () => {
    setLanguage(language)
    const { socket, view } = await opened({ there: [YOU, SANNE] })
    expect(socket.sent[0]).toMatchObject({ type: 'join' })
    const screenOf = screen.getByRole('dialog', { name: text.title })
    const counts = within(screenOf).getByRole('list')
    expect(
      within(counts)
        .getAllByRole('listitem')
        .map((item) => item.getAttribute('aria-label')),
    ).toEqual(text.counts)
    expect(screen.getByText(text.presence)).toBeVisible()
    // The countries of the player who is away are drawn as away, the others in their colour.
    expect(land('CZE')).toHaveAttribute('data-away')
    expect(land('FRA')).not.toHaveAttribute('data-away')
    socket.receive(told(view))
    expect(screen.getByText(text.everybody)).toBeVisible()
    expect(land('CZE')).not.toHaveAttribute('data-away')
    expect(dutchLeaks(language)).toEqual([])
  })

  it('asks you to defend a country, and plays the battle in its room when you do', async () => {
    setLanguage(language)
    const { user, socket, rooms, view } = await opened({ challenges: [CHALLENGE] })
    const dialog = screen.getByRole('alertdialog', { name: text.challenge })
    expect(dialog).toHaveAccessibleDescription(text.bot)
    const defend = within(dialog).getByRole('button', { name: text.defend })
    expect(defend).toHaveFocus()
    expect(dutchLeaks(language)).toEqual([])
    await user.click(defend)
    expect(socket.sent.at(-1)).toEqual({ type: 'defend', challenge: CHALLENGE.id })

    // The world makes the room of the battle and says where it is.
    const fight = {
      country: 'BEL',
      attacker: SANNE,
      defender: { kind: 'player', id: YOU },
      since: 1,
    } as const
    const fighting = { ...view, fights: [fight] }
    socket.receive(told(fighting, { room: 'BCDF' }))
    const room = await vi.waitFor(() => {
      const found = rooms[0]
      if (!found) throw new Error('no room yet')
      return found
    })
    room.open()
    room.receive(duelRoom([]))
    expect(await screen.findByRole('heading', { name: text.battle })).toBeVisible()
    // A battle has no rematch and no leaving.
    room.receive(duelRoom(YOU_WIN))
    const result = await screen.findByRole('heading', { name: text.held })
    expect(result).toHaveFocus()
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toContain(text.toMap)
    expect(
      screen.queryByRole('button', { name: /Nog een keer|Play again|Noch ien kear/ }),
    ).toBeNull()
    expect(dutchLeaks(language)).toEqual([])

    // Back on the map, though the world still names the room for a moment.
    await user.click(screen.getByRole('button', { name: text.toMap }))
    expect(await screen.findByRole('dialog', { name: text.title })).toBeVisible()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('says that the other was away for too long when the battle ends that way', async () => {
    setLanguage(language)
    const { socket, rooms, view } = await opened()
    const fight = {
      country: 'BEL',
      attacker: SANNE,
      defender: { kind: 'player', id: YOU },
      since: 1,
    } as const
    socket.receive(told({ ...view, fights: [fight] }, { room: 'BCDF' }))
    const room = await vi.waitFor(() => {
      const found = rooms[0]
      if (!found) throw new Error('no room yet')
      return found
    })
    room.open()
    room.receive(duelRoom([], 'X'))
    expect(await screen.findByRole('heading', { name: text.away })).toBeVisible()
    expect(dutchLeaks(language)).toEqual([])
  })

  it('says what a bot did for you when you didn’t answer', async () => {
    setLanguage(language)
    const { socket, view } = await opened({ challenges: [CHALLENGE] })
    expect(screen.getByRole('alertdialog')).toBeVisible()
    // A minute later the bot has defended Belgium, and lost it.
    const after: WorldView = {
      ...view,
      owners: { ...view.owners, BEL: { kind: 'player', id: SANNE } },
      battles: [
        {
          country: 'BEL',
          attacker: SANNE,
          defender: { kind: 'player', id: YOU },
          result: 'attacker',
          gameId: 'game000000000001',
          at: 1,
        },
      ],
    }
    socket.receive(told(after))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByText(text.conquered)).toBeVisible()
    expect(land('BEL')).toHaveAttribute('data-holder', 'player')
    expect(dutchLeaks(language)).toEqual([])
  })

  it('waits with you while the other decides, and plays against their bot when they don’t', async () => {
    setLanguage(language)
    const { user, socket, attack, view } = await opened()
    await user.click(land('FRA'))
    await user.click(screen.getByRole('button', { name: text.attackFrance }))
    expect(attack).toHaveBeenCalledWith(WORLD_ID, expect.any(String), 'FRA', null)
    const mine: Challenge = { ...CHALLENGE, country: 'FRA', attacker: YOU, defender: SANNE }
    socket.receive(told(view, { challenges: [mine] }))
    expect(screen.getByText(text.deciding)).toBeVisible()
    // Another attack has to wait.
    const again = screen.getByRole('button', { name: text.attackFrance })
    expect(again).toHaveAttribute('aria-disabled', 'true')
    expect(again).toHaveAccessibleDescription(text.wait)
    await user.click(again)
    expect(attack).toHaveBeenCalledOnce()
    expect(dutchLeaks(language)).toEqual([])

    // Sanne didn't answer: the world hands you the battle against the bot that stands in.
    const standIn: Attack = {
      id: mine.id,
      country: 'FRA',
      defender: { level: 'hard', character: 'balanced', country: 'FRA' },
      shapes: ['cross', 'circle'],
    }
    const fight = {
      country: 'FRA',
      attacker: YOU,
      defender: { kind: 'player', id: SANNE },
      since: 1,
    } as const
    socket.receive(told({ ...view, fights: [fight] }, { attack: standIn }))
    expect(await screen.findByRole('heading', { name: text.standIn })).toBeVisible()
  })

  it('says who is playing for a country that is busy, and offers no attack', async () => {
    setLanguage(language)
    const view = togetherView({
      fights: [
        { country: 'POL', attacker: TIES, defender: { kind: 'bot', country: 'POL' }, since: 1 },
      ],
    })
    const { user, attack } = await opened({}, view)
    await user.click(land('POL'))
    const button = screen.getByRole('button', { name: text.attackPoland })
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).toHaveAccessibleDescription(text.busy)
    await user.click(button)
    expect(attack).not.toHaveBeenCalled()
    expect(dutchLeaks(language)).toEqual([])
  })

  it('says whose country is locked, and why', async () => {
    setLanguage(language)
    const { user } = await opened({ there: [YOU, SANNE] })
    await user.click(land('CZE'))
    expect(screen.getByRole('heading', { name: text.lockedTitle })).toBeVisible()
    expect(screen.getByText(text.locked)).toBeVisible()
    expect(screen.queryByRole('button', { name: /Tsjechië|Czechia/ })).toBeNull()
    expect(dutchLeaks(language)).toEqual([])
  })

  it('keeps the map when the connection is lost, says so, and waits with attacking', async () => {
    setLanguage(language)
    const { user, socket, sockets, attack, view } = await opened()
    socket.drop()
    expect(screen.getByRole('status')).toHaveTextContent(text.lost)
    expect(document.querySelector('svg.world-map')).not.toBeNull()
    await user.click(land('FRA'))
    const button = screen.getByRole('button', { name: text.attackFrance })
    expect(button).toHaveAttribute('aria-disabled', 'true')
    await user.click(button)
    expect(attack).not.toHaveBeenCalled()
    expect(dutchLeaks(language)).toEqual([])

    // It comes back by itself, and joins again.
    const next = await vi.waitFor(
      () => {
        const found = sockets[1]
        if (!found) throw new Error('no second socket yet')
        return found
      },
      { timeout: 2000 },
    )
    next.open()
    next.receive(told(view))
    expect(next.sent[0]).toMatchObject({ type: 'join' })
    expect(screen.queryByText(text.lost)).toBeNull()
    expect(screen.getByRole('button', { name: text.attackFrance })).not.toHaveAttribute(
      'aria-disabled',
    )
  })
})

describe('the end of a world together', () => {
  it('shows a player who is out the end for themselves, and lets them look on', async () => {
    const view = togetherView()
    const out: WorldView = {
      ...view,
      players: view.players.map((player) => (player.id === YOU ? { ...player, lives: 0 } : player)),
      owners: Object.fromEntries(
        Object.entries(view.owners).map(([code, owner]) => [
          code,
          owner.kind === 'player' && owner.id === YOU ? { kind: 'player', id: SANNE } : owner,
        ]),
      ),
      battles: [
        {
          country: 'FRA',
          attacker: YOU,
          defender: { kind: 'player', id: SANNE },
          result: 'defender',
          gameId: 'game000000000001',
          at: 1,
        },
      ],
    }
    const user = userEvent.setup()
    const api: WorldApi = {
      createWorld: () => Promise.resolve({ ok: false, error: 'network' }),
      getWorld: () => Promise.resolve({ ok: true, value: out }),
      attack: () => Promise.resolve({ ok: false, error: 'out' }),
      nameSquire: () => Promise.resolve({ ok: false, error: 'network' }),
      handIn: () => Promise.resolve({ ok: false, error: 'network' }),
    }
    render(
      <WorldPage
        id={WORLD_ID}
        api={api}
        load={load}
        createSocket={() => new FakeSocket() as unknown as WebSocket}
      />,
    )
    expect(
      await screen.findByRole('heading', {
        name: 'Je levens zijn op. Sanne won het laatste potje en krijgt al je landen.',
      }),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Bekijk de kaart' }))
    expect(await screen.findByRole('dialog', { name: 'Wereld met 3' })).toBeVisible()
  })

  it('says who won the world', async () => {
    const view = togetherView()
    const won: WorldView = { ...view, endedAt: view.startedAt + 1000, winner: SANNE }
    const api: WorldApi = {
      createWorld: () => Promise.resolve({ ok: false, error: 'network' }),
      getWorld: () => Promise.resolve({ ok: true, value: won }),
      attack: () => Promise.resolve({ ok: false, error: 'world-over' }),
      nameSquire: () => Promise.resolve({ ok: false, error: 'network' }),
      handIn: () => Promise.resolve({ ok: false, error: 'network' }),
    }
    render(
      <WorldPage
        id={WORLD_ID}
        api={api}
        load={load}
        createSocket={() => new FakeSocket() as unknown as WebSocket}
      />,
    )
    expect(await screen.findByRole('heading', { name: 'Sanne wint de wereld!' })).toBeVisible()
  })
})

describe.each(['nl', 'en', 'fy'] as const)('the question after a duel in %s', (language) => {
  /** You attack Sanne's France in a duel and get five in a row. */
  async function wonDuel() {
    setLanguage(language)
    const page = await opened()
    const fight = {
      country: 'FRA',
      attacker: YOU,
      defender: { kind: 'player', id: SANNE },
      since: 1,
    } as const
    page.socket.receive(told({ ...page.view, fights: [fight] }, { room: 'BCDF' }))
    const room = await vi.waitFor(() => {
      const found = page.rooms[0]
      if (!found) throw new Error('no room yet')
      return found
    })
    room.open()
    room.receive(duelRoom([]))
    room.receive(duelRoom(YOU_WIN))
    // What the world says once the room has told it how the battle ended.
    const after: WorldView = {
      ...page.view,
      owners: { ...page.view.owners, FRA: { kind: 'player', id: YOU } },
      battles: [
        {
          country: 'FRA',
          attacker: YOU,
          defender: { kind: 'player', id: SANNE },
          result: 'attacker',
          gameId: 'game000000000001',
          at: 1,
        },
      ],
    }
    return { ...page, after }
  }

  const t = textFor(language)
  const country = countryName(t, 'FRA')
  const ask = () => screen.queryByRole('heading', { name: t('world.squire.ask', { country }) })

  it('asks once the world has given you the country, and names it', async () => {
    const { user, socket, nameSquire, after } = await wonDuel()
    expect(ask()).toBeNull()
    socket.receive(told(after))
    expect(ask()).toBeInTheDocument()
    expect(dutchLeaks(language)).toEqual([])
    const named: WorldView = { ...after, squires: ['FRA'] }
    nameSquire.mockResolvedValueOnce({ ok: true, value: named })
    await user.click(screen.getByRole('button', { name: t('world.squire.make') }))
    expect(nameSquire).toHaveBeenCalledWith(WORLD_ID, expect.any(String), 'FRA')
    socket.receive(told(named))
    expect(await screen.findByText(t('world.squire.yours', { country }))).toHaveAttribute(
      'role',
      'status',
    )
    await waitFor(() => {
      expect(screen.getByRole('button', { name: t('world.result.toMap') })).toHaveFocus()
    })
  })

  it('does nothing with Nu niet', async () => {
    const { user, socket, nameSquire, after } = await wonDuel()
    socket.receive(told(after))
    await user.click(screen.getByRole('button', { name: t('world.squire.notNow') }))
    expect(ask()).toBeNull()
    expect(nameSquire).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: t('world.result.toMap') })).toHaveFocus()
  })
})
