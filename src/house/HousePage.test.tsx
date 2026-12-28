import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HouseMember, HouseServerMessage, HouseState } from '../../shared/house-protocol.ts'
import type { GameSummary } from '../../shared/protocol.ts'
import { SHAPE_IDS } from '../../shared/shapes.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import {
  getLastHouse,
  getName,
  getShape,
  getToken,
  setLastHouse,
  setName,
  setRoomChoice,
  setShape,
} from '../online/identity.ts'
import { HousePage } from './HousePage.tsx'
import type { HouseDeps } from './useHouse.ts'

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
  receive(message: HouseServerMessage) {
    act(() => this.onmessage?.({ data: JSON.stringify(message) }))
  }
  closeFromServer(code: number) {
    this.readyState = 3
    act(() => this.onclose?.({ code }))
  }
}

function setup(exists = true, played: GameSummary[] = [], worlds?: HouseDeps['worlds']) {
  const sockets: FakeSocket[] = []
  const deps: HouseDeps = {
    ...(worlds === undefined ? {} : { worlds }),
    api: {
      createHouse: vi.fn(() => Promise.resolve('123456')),
      houseExists: vi.fn(() => Promise.resolve(exists)),
      houseGames: vi.fn(() => Promise.resolve(played)),
    },
    createSocket: () => {
      const socket = new FakeSocket()
      sockets.push(socket)
      return socket as unknown as WebSocket
    },
  }
  render(<HousePage code="123456" deps={deps} />)
  return { sockets, deps }
}

const house = (members: HouseState['members'], you = 'a'): HouseState => ({
  type: 'state',
  code: '123456',
  you,
  members,
})

/** Says who you are, comes in, and lets the house answer. */
async function enter(name = 'Anna') {
  const user = userEvent.setup()
  const field = screen.getByLabelText(/Je naam|Your name|Dyn namme/)
  await user.clear(field)
  await user.type(field, `${name}{Enter}`)
  return user
}

async function connected(sockets: FakeSocket[]) {
  await vi.waitFor(() => {
    expect(sockets).toHaveLength(1)
  })
  const socket = sockets[0]
  if (!socket) throw new Error('no socket')
  socket.open()
  return socket
}

afterEach(() => {
  window.localStorage.clear()
})

describe('HousePage', () => {
  it('asks who you are first, with the name of last time filled in', () => {
    setName('Anna')
    const { sockets } = setup()
    expect(screen.getByRole('heading', { name: 'Wie ben je?' })).toBeVisible()
    expect(screen.getByLabelText('Je naam')).toHaveValue('Anna')
    expect(sockets).toHaveLength(0)
  })

  it('needs a name to come in', async () => {
    const { sockets } = setup()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Kom binnen' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Vul je naam in')
    expect(screen.getByLabelText('Je naam')).toHaveAttribute('aria-invalid', 'true')
    expect(sockets).toHaveLength(0)
  })

  it('comes in with the name, the token and the shape of last time, and remembers the name', async () => {
    setShape('heart')
    const { sockets } = setup()
    await enter('  Bas ')
    const socket = await connected(sockets)
    expect(socket.sent).toEqual([{ type: 'join', token: getToken(), name: 'Bas', shape: 'heart' }])
    expect(getName()).toBe('Bas')
  })

  it('shows who is there, with a number for a name that came before, and what they do', async () => {
    const { sockets } = setup()
    await enter()
    const socket = await connected(sockets)
    socket.receive(
      house([
        { id: 'a', name: 'Anna', shape: 'heart', status: 'free' },
        { id: 'b', name: 'Anna', number: 2, status: 'free' },
      ]),
    )
    const people = within(screen.getByRole('region', { name: 'Wie er is' }))
    const items = people.getAllByRole('listitem').map((item) => item.textContent)
    expect(items).toEqual(['Anna – jij – vrij', 'Anna (2) – kiest nog – vrij'])
    expect(screen.getByLabelText('Code 1 2 3 4 5 6')).toHaveTextContent('123456')
    expect(screen.getByText(/\/huis\/123456$/)).toBeVisible()
    expect(getLastHouse()).toBe('123456')
  })

  it('fetches the played games of the house, and again when the house has one more', async () => {
    const game: GameSummary = {
      id: 'playedplayedplay',
      finishedAt: 1,
      players: [
        { id: 'heart', name: 'Anna' },
        { id: 'star', name: 'Bas' },
      ],
      result: { kind: 'draw' },
      width: 3,
      height: 3,
      moves: 9,
    }
    const { sockets, deps } = setup(true, [game])
    await enter()
    const socket = await connected(sockets)
    const members: HouseMember[] = [{ id: 'a', name: 'Anna', shape: 'heart', status: 'free' }]
    socket.receive({ ...house(members), played: 1 })
    expect(await screen.findByRole('link', { name: /Gelijkspel/ })).toHaveAttribute(
      'href',
      '/spel/playedplayedplay',
    )
    expect(deps.api.houseGames).toHaveBeenCalledTimes(1)
    socket.receive({ ...house(members), played: 1 })
    expect(deps.api.houseGames).toHaveBeenCalledTimes(1)
    socket.receive({ ...house(members), played: 2 })
    await vi.waitFor(() => {
      expect(deps.api.houseGames).toHaveBeenCalledTimes(2)
    })
    expect(deps.api.houseGames).toHaveBeenCalledWith('123456')
  })

  it('says so when you are on your own', async () => {
    const { sockets } = setup()
    await enter()
    const socket = await connected(sockets)
    socket.receive(house([{ id: 'a', name: 'Anna', status: 'free' }]))
    expect(screen.getByText('Je bent nog alleen. Geef de code aan de anderen.')).toBeVisible()
  })

  it('cannot choose the shape of a bot that plays a game of the house', async () => {
    const { sockets } = setup()
    await enter()
    const socket = await connected(sockets)
    socket.receive({
      ...house([
        { id: 'a', name: 'Anna', status: 'free' },
        { id: 'b', name: 'Bas', shape: 'star', status: 'playing' },
        { id: 'c', name: 'Cor', shape: 'moon', status: 'playing' },
      ]),
      games: [
        {
          room: 'BCDF',
          field: { width: 7, height: 7, winLength: 5 },
          players: ['b', 'c'],
          guests: [],
          bots: ['cross', 'circle'],
        },
      ],
    })
    expect(screen.getByRole('button', { name: 'kruis, van Bot 1' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'cirkel, van Bot 2' })).toBeDisabled()
  })

  it('cannot choose the shape of a bot between two rounds either', async () => {
    const { sockets } = setup()
    await enter()
    const socket = await connected(sockets)
    socket.receive({
      ...house([
        { id: 'a', name: 'Anna', status: 'free' },
        { id: 'b', name: 'Bas', shape: 'star', status: 'free' },
      ]),
      games: [],
      between: [['cross', 'circle']],
    })
    expect(screen.getByRole('button', { name: 'kruis, van Bot 1' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'cirkel, van Bot 2' })).toBeDisabled()
  })

  it('chooses a shape, and the shapes of the others cannot be chosen', async () => {
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    socket.receive(
      house([
        { id: 'a', name: 'Anna', status: 'free' },
        { id: 'b', name: 'Bas', shape: 'star', status: 'free' },
      ]),
    )
    expect(screen.getByRole('button', { name: 'ster, van Bas' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'hart' }))
    expect(socket.sent.at(-1)).toEqual({ type: 'choose', shape: 'heart' })

    socket.receive({ type: 'error', error: 'shape-taken' })
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Die vorm heeft iemand anders in het huis al',
    )
    socket.receive(house([{ id: 'a', name: 'Anna', shape: 'heart', status: 'free' }]))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(getShape()).toBe('heart')
  })

  it('says so when the house does not exist', async () => {
    setup(false)
    await enter()
    expect(await screen.findByRole('alert')).toHaveTextContent('Dit huis bestaat niet (meer)')
  })

  it('says so when the house is full', async () => {
    const { sockets } = setup()
    await enter()
    const socket = await connected(sockets)
    socket.receive({ type: 'error', error: 'house-full' })
    socket.closeFromServer(4409)
    expect(screen.getByRole('alert')).toHaveTextContent('Dit huis is vol')
  })
})

describe('the worlds of a house', () => {
  it('asks each world how it goes, and shows it in "Spellen in het huis"', async () => {
    const getWorld = vi.fn((id: string) =>
      Promise.resolve({
        ok: true as const,
        value: {
          id,
          map: 'europe' as const,
          field: { width: 7, height: 7, winLength: 5 },
          players: [
            { id: '1', name: 'Anna', shape: 'heart' as const, country: 'NLD', lives: 3 },
            { id: '2', name: 'Bas', shape: 'star' as const, country: 'BEL', lives: 0 },
          ],
          owners: {},
          battles: [],
          fights: [],
          squires: [],
          startedAt: 0,
          endedAt: 1,
          winner: '1',
        },
      }),
    )
    const { sockets } = setup(true, [], { getWorld })
    await enter()
    const socket = await connected(sockets)
    const state: HouseState = {
      ...house([{ id: 'a', name: 'Anna', shape: 'heart', status: 'free' }]),
      worlds: [
        {
          id: 'worldworldworld1',
          map: 'europe',
          field: { width: 7, height: 7, winLength: 5 },
          players: [
            { name: 'Anna', shape: 'heart' as const },
            { name: 'Bas', shape: 'star' as const },
          ],
        },
      ],
    }
    socket.receive(state)
    expect(await screen.findByText(/Anna heeft gewonnen/)).toBeVisible()
    // Without a token: anybody with the link sees the world the same way.
    expect(getWorld).toHaveBeenCalledWith('worldworldworld1', null)
    // A new state with the same worlds asks nothing again.
    socket.receive({ ...state })
    expect(getWorld).toHaveBeenCalledTimes(1)
  })
})

describe('inviting in the house', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  const free = (id: string, name: string, shape?: HouseMember['shape']): HouseMember => ({
    id,
    name,
    ...(shape ? { shape } : {}),
    status: 'free',
  })

  it('invites those who are chosen to a game on the field that is chosen', async () => {
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    socket.receive(
      house([
        free('a', 'Anna', 'heart'),
        free('b', 'Bas', 'star'),
        free('c', 'Cor'),
        { id: 'd', name: 'Dirk', shape: 'moon', status: 'playing' },
      ]),
    )
    const form = within(screen.getByRole('form', { name: 'Een spel beginnen' }))
    // Only who is free and has a shape can be invited.
    expect(form.getAllByRole('checkbox').map((box) => box.closest('label')?.textContent)).toEqual([
      'Bas',
    ])
    await user.click(form.getByRole('button', { name: 'Nodig uit' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Kies wie er meespeelt.')
    await user.click(form.getByRole('checkbox', { name: 'Bas' }))
    await user.click(form.getByRole('button', { name: /Groter/ }))
    await user.click(form.getByRole('button', { name: 'Nodig uit' }))
    expect(socket.sent.at(-1)).toEqual({
      type: 'invite',
      people: ['b'],
      field: { width: 7, height: 7, winLength: 5 },
    })
  })

  it('starts with bom en gum on when the last room had it', async () => {
    setRoomChoice({ players: 2, field: { width: 7, height: 7, winLength: 5 }, tools: true })
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    socket.receive(house([free('a', 'Anna', 'heart'), free('b', 'Bas', 'star')]))
    const form = within(screen.getByRole('form', { name: 'Een spel beginnen' }))
    await user.click(form.getByRole('checkbox', { name: 'Bas' }))
    await user.click(form.getByRole('button', { name: 'Nodig uit' }))
    expect(socket.sent.at(-1)).toMatchObject({ type: 'invite', tools: true })
  })

  it('ticks no more people than the field takes, the one who invites counted', async () => {
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    socket.receive(
      house([
        free('a', 'Anna', 'heart'),
        free('b', 'Bas', 'star'),
        free('c', 'Cor', 'moon'),
        free('d', 'Dirk', 'bolt'),
      ]),
    )
    const form = within(screen.getByRole('form', { name: 'Een spel beginnen' }))
    await user.click(form.getByRole('checkbox', { name: 'Bas' }))
    await user.click(form.getByRole('checkbox', { name: 'Cor' }))
    // Classic 3 × 3 takes three players.
    expect(form.getByRole('checkbox', { name: 'Dirk' })).toBeDisabled()
    await user.click(form.getByRole('button', { name: /^Groter/ }))
    expect(form.getByRole('checkbox', { name: 'Dirk' })).toBeEnabled()
  })

  it('keeps the people ticked on a smaller field, and says why it sends nothing', async () => {
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    socket.receive(
      house([
        free('a', 'Anna', 'heart'),
        free('b', 'Bas', 'star'),
        free('c', 'Cor', 'moon'),
        free('d', 'Dirk', 'bolt'),
      ]),
    )
    const form = within(screen.getByRole('form', { name: 'Een spel beginnen' }))
    await user.click(form.getByRole('button', { name: /^Groter/ }))
    for (const name of ['Bas', 'Cor', 'Dirk']) {
      await user.click(form.getByRole('checkbox', { name }))
    }
    await user.click(form.getByRole('button', { name: /^Klassiek/ }))
    for (const name of ['Bas', 'Cor', 'Dirk']) {
      expect(form.getByRole('checkbox', { name })).toBeChecked()
    }
    const sent = socket.sent.length
    await user.click(form.getByRole('button', { name: 'Nodig uit' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Op dit veld kunnen hooguit 3 spelers.')
    expect(socket.sent).toHaveLength(sent)

    await user.click(form.getByRole('checkbox', { name: 'Dirk' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await user.click(form.getByRole('button', { name: 'Nodig uit' }))
    expect(socket.sent.at(-1)).toEqual({
      type: 'invite',
      people: ['b', 'c'],
      field: { width: 3, height: 3, winLength: 3 },
    })
  })

  it('invites to a game on a field with an outline, and says which it is', async () => {
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    socket.receive(house([free('a', 'Anna', 'heart'), free('b', 'Bas', 'star')]))
    const form = within(screen.getByRole('form', { name: 'Een spel beginnen' }))
    await user.click(form.getByRole('checkbox', { name: 'Bas' }))
    await user.click(form.getByRole('button', { name: /^Plus/ }))
    await user.click(form.getByRole('button', { name: 'Nodig uit' }))
    expect(socket.sent.at(-1)).toEqual({
      type: 'invite',
      people: ['b'],
      field: { width: 9, height: 9, winLength: 5, outline: 'plus' },
    })
  })

  it('invites to a world: only fields of more than 36 cells, 7 × 7 first', async () => {
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    socket.receive(house([free('a', 'Anna', 'heart'), free('b', 'Bas', 'star')]))
    const form = within(screen.getByRole('form', { name: 'Een spel beginnen' }))
    // One game is the choice until another one is made.
    expect(form.getByRole('button', { name: 'Eén spel' })).toHaveAttribute('aria-pressed', 'true')
    expect(form.getByRole('button', { name: /^Klassiek/ })).toBeVisible()
    await user.click(form.getByRole('checkbox', { name: 'Bas' }))
    await user.click(form.getByRole('button', { name: 'Wereld' }))
    expect(form.getByRole('button', { name: 'Wereld' })).toHaveAttribute('aria-pressed', 'true')
    // 3 × 3 is no field for a world: it becomes 7 × 7 with five in a row, and the small ones go.
    expect(form.queryByRole('button', { name: /^Klassiek/ })).not.toBeInTheDocument()
    expect(form.getByRole('button', { name: /^Groter/ })).toHaveAttribute('aria-pressed', 'true')
    await user.click(form.getByRole('button', { name: 'Nodig uit' }))
    expect(socket.sent.at(-1)).toEqual({
      type: 'invite',
      people: ['b'],
      field: { width: 7, height: 7, winLength: 5 },
      world: true,
      map: 'europe',
    })
    // Back to one game sends no world, and the small fields are there again.
    socket.receive(house([free('a', 'Anna', 'heart'), free('b', 'Bas', 'star')]))
    await user.click(form.getByRole('button', { name: 'Eén spel' }))
    expect(form.getByRole('button', { name: /^Klassiek/ })).toBeVisible()
    await user.click(form.getByRole('checkbox', { name: 'Bas' }))
    await user.click(form.getByRole('button', { name: 'Nodig uit' }))
    expect(socket.sent.at(-1)).not.toHaveProperty('world')
  })

  it('invites at most eight to a world, the one who invites counted', async () => {
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    const others = ['star', 'moon', 'bolt', 'square', 'diamond', 'plus', 'cross', 'circle'] as const
    socket.receive(
      house([
        free('a', 'Anna', 'heart'),
        ...others.map((shape, index) =>
          free(`p${index.toString()}`, `Speler ${index.toString()}`, shape),
        ),
      ]),
    )
    const form = within(screen.getByRole('form', { name: 'Een spel beginnen' }))
    await user.click(form.getByRole('button', { name: /^Groter/ }))
    // 7 × 7 takes nine players in one game.
    for (const box of form.getAllByRole('checkbox')) await user.click(box)
    expect(form.getAllByRole('checkbox').every((box) => (box as HTMLInputElement).checked)).toBe(
      true,
    )
    await user.click(form.getByRole('button', { name: 'Wereld' }))
    const sent = socket.sent.length
    await user.click(form.getByRole('button', { name: 'Nodig uit' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Een wereld in Europa heeft ten hoogste 8 spelers.',
    )
    expect(socket.sent).toHaveLength(sent)
    await user.click(form.getByRole('checkbox', { name: 'Speler 7' }))
    // Seven others and the one who invites are eight; nobody else can be ticked.
    expect(form.getByRole('checkbox', { name: 'Speler 7' })).toBeDisabled()
    await user.click(form.getByRole('button', { name: 'Nodig uit' }))
    const message = socket.sent.at(-1) as { people: string[]; world: boolean }
    expect(message.world).toBe(true)
    expect(message.people).toHaveLength(7)
  })

  it('shows an invitation to a world, and says the world waits for the others', async () => {
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    const invited = (answer: 'open' | 'yes'): HouseState => ({
      ...house([
        { id: 'a', name: 'Anna', shape: 'heart', status: 'invited' },
        { id: 'b', name: 'Bas', shape: 'star', status: 'inviting' },
      ]),
      invitation: {
        from: 'b',
        field: { width: 7, height: 7, winLength: 5 },
        world: true,
        people: [{ id: 'a', answer }],
      },
    })
    // An invitation from a house before maps names none: its world is in Europe.
    socket.receive(invited('open'))
    const card = within(
      screen.getByRole('region', { name: 'Bas nodigt je uit voor een wereld in Europa' }),
    )
    expect(card.getByText(/Voor een wereld in Europa op 7 × 7/)).toBeVisible()
    await user.click(card.getByRole('button', { name: 'Speel mee' }))
    expect(socket.sent.at(-1)).toEqual({ type: 'answer', yes: true })
    socket.receive(invited('yes'))
    expect(screen.getByRole('status')).toHaveTextContent('Na een minuut begint de wereld')
  })

  it('invites fifteen others to a world on Eurasia (#281)', async () => {
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    socket.receive(
      house([
        free('a', 'Anna', 'heart'),
        ...SHAPE_IDS.filter((shape) => shape !== 'heart')
          .slice(0, 16)
          .map((shape, index) => free(`p${index.toString()}`, `Speler ${index.toString()}`, shape)),
      ]),
    )
    const form = within(screen.getByRole('form', { name: 'Een spel beginnen' }))
    await user.click(form.getByRole('button', { name: 'Wereld' }))
    const maps = within(form.getByRole('group', { name: 'Kaart' }))
    await user.click(maps.getByRole('button', { name: 'Eurazië 93 landen' }))
    for (const box of form.getAllByRole('checkbox', { name: /^Speler/ })) {
      if (!(box as HTMLInputElement).disabled) await user.click(box)
    }
    // Fifteen others and the one who invites are sixteen: nobody else can be ticked.
    expect(
      form
        .getAllByRole('checkbox', { name: /^Speler/ })
        .filter((box) => (box as HTMLInputElement).checked),
    ).toHaveLength(15)
    await user.click(form.getByRole('button', { name: 'Nodig uit' }))
    const message = socket.sent.at(-1) as { people: string[]; world: boolean; map: string }
    expect(message).toMatchObject({ world: true, map: 'eurasia' })
    expect(message.people).toHaveLength(15)
  })

  it('invites to a world in Asia with the tiles "Kaart", and says the map in the invitation (#182)', async () => {
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    socket.receive(house([free('a', 'Anna', 'heart'), free('b', 'Bas', 'star')]))
    const form = within(screen.getByRole('form', { name: 'Een spel beginnen' }))
    // The tiles are only there for a world.
    expect(form.queryByRole('group', { name: 'Kaart' })).not.toBeInTheDocument()
    await user.click(form.getByRole('button', { name: 'Wereld' }))
    const maps = within(form.getByRole('group', { name: 'Kaart' }))
    expect(maps.getByRole('button', { name: 'Europa 47 landen' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.click(maps.getByRole('button', { name: 'Azië 48 landen' }))
    expect(maps.getByRole('button', { name: 'Azië 48 landen' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.click(form.getByRole('checkbox', { name: 'Bas' }))
    await user.click(form.getByRole('button', { name: 'Nodig uit' }))
    expect(socket.sent.at(-1)).toEqual({
      type: 'invite',
      people: ['b'],
      field: { width: 7, height: 7, winLength: 5 },
      world: true,
      map: 'asia',
    })

    socket.receive({
      ...house([
        { id: 'a', name: 'Anna', shape: 'heart', status: 'invited' },
        { id: 'b', name: 'Bas', shape: 'star', status: 'inviting' },
      ]),
      invitation: {
        from: 'b',
        field: { width: 7, height: 7, winLength: 5 },
        world: true,
        map: 'asia',
        people: [{ id: 'a', answer: 'open' }],
      },
    })
    const card = within(
      screen.getByRole('region', { name: 'Bas nodigt je uit voor een wereld in Azië' }),
    )
    expect(
      card.getByText(
        'Voor een wereld in Azië op 7 × 7, vijf op een rij. Je kiest straks je land. Je hebt een minuut om te antwoorden.',
      ),
    ).toBeVisible()
  })

  it('invites to an easier world only when it is ticked, and offers it only for a world', async () => {
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    socket.receive(house([free('a', 'Anna', 'heart'), free('b', 'Bas', 'star')]))
    const form = within(screen.getByRole('form', { name: 'Een spel beginnen' }))
    expect(form.queryByRole('checkbox', { name: 'Makkelijkere wereld' })).toBeNull()
    await user.click(form.getByRole('button', { name: 'Wereld' }))
    const box = form.getByRole('checkbox', { name: 'Makkelijkere wereld' })
    expect(box).not.toBeChecked()
    expect(box).toHaveAccessibleDescription('De Moeilijke landen spelen als Gemiddelde landen.')
    await user.click(box)
    await user.click(form.getByRole('checkbox', { name: 'Bas' }))
    await user.click(form.getByRole('button', { name: 'Nodig uit' }))
    expect(socket.sent.at(-1)).toMatchObject({ type: 'invite', world: true, easier: true })
  })

  it.each([
    ['en', 'World', 'Easier world', 'The Hard countries play as Medium ones.'],
    ['fy', 'Wrâld', 'Makliker wrâld', 'De Dreeche lannen spylje as Gemiddelde lannen.'],
  ] as const)('offers the tick for a world in %s', async (language, world, label, hint) => {
    setLanguage(language)
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    socket.receive(house([free('a', 'Anna', 'heart'), free('b', 'Bas', 'star')]))
    await user.click(screen.getByRole('button', { name: world }))
    expect(screen.getByRole('checkbox', { name: label })).toHaveAccessibleDescription(hint)
    expect(dutchLeaks(language)).toEqual([])
  })

  it('invites to a world on Eurasia with the third tile, and says the map in the invitation', async () => {
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    socket.receive(house([free('a', 'Anna', 'heart'), free('b', 'Bas', 'star')]))
    const form = within(screen.getByRole('form', { name: 'Een spel beginnen' }))
    await user.click(form.getByRole('button', { name: 'Wereld' }))
    const maps = within(form.getByRole('group', { name: 'Kaart' }))
    expect(maps.getByRole('button', { name: 'Europa 47 landen' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.click(maps.getByRole('button', { name: 'Eurazië 93 landen' }))
    await user.click(form.getByRole('checkbox', { name: 'Bas' }))
    await user.click(form.getByRole('button', { name: 'Nodig uit' }))
    expect(socket.sent.at(-1)).toMatchObject({ type: 'invite', world: true, map: 'eurasia' })
    expect(socket.sent.at(-1)).not.toHaveProperty('easier')
    socket.receive({
      ...house([
        { id: 'a', name: 'Anna', shape: 'heart', status: 'invited' },
        { id: 'b', name: 'Bas', shape: 'star', status: 'inviting' },
      ]),
      invitation: {
        from: 'b',
        field: { width: 7, height: 7, winLength: 5 },
        world: true,
        map: 'eurasia',
        people: [{ id: 'a', answer: 'open' }],
      },
    })
    expect(
      screen.getByRole('region', { name: 'Bas nodigt je uit voor een wereld in Eurazië' }),
    ).toBeVisible()
  })

  it('asks for a shape before inviting, and says so when nobody is free', async () => {
    const { sockets } = setup()
    await enter()
    const socket = await connected(sockets)
    socket.receive(house([free('a', 'Anna'), free('b', 'Bas', 'star')]))
    expect(screen.getByText('Kies eerst je vorm, dan kun je anderen uitnodigen.')).toBeVisible()
    socket.receive(
      house([
        free('a', 'Anna', 'heart'),
        { id: 'b', name: 'Bas', shape: 'star', status: 'playing' },
      ]),
    )
    expect(screen.getByText('Er is nu niemand vrij om uit te nodigen.')).toBeVisible()
  })

  it('shows an invitation, answers it, and shows how the others invited with you answered', async () => {
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    const invited = (answers: Record<string, 'open' | 'yes' | 'no'>): HouseState => ({
      ...house([
        { id: 'a', name: 'Anna', shape: 'heart', status: 'invited' },
        { id: 'b', name: 'Bas', shape: 'star', status: 'inviting' },
        { id: 'c', name: 'Cor', shape: 'moon', status: answers.c === 'no' ? 'free' : 'invited' },
      ]),
      invitation: {
        from: 'b',
        field: { width: 3, height: 3, winLength: 3 },
        people: Object.entries(answers).map(([id, answer]) => ({ id, answer })),
      },
    })
    socket.receive(invited({ a: 'open', c: 'open' }))
    const card = within(screen.getByRole('region', { name: 'Bas nodigt je uit' }))
    expect(card.getByText(/3 × 3/)).toBeVisible()
    const rows = () =>
      within(screen.getByRole('region', { name: 'Wie er is' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    expect(rows()).toEqual([
      'Anna – jij – uitgenodigd',
      'Bas – nodigt uit',
      'Cor – ook uitgenodigd',
    ])
    // Nobody who is invited invites somebody else.
    expect(screen.queryByRole('form', { name: 'Een spel beginnen' })).not.toBeInTheDocument()

    await user.click(card.getByRole('button', { name: 'Speel mee' }))
    expect(socket.sent.at(-1)).toEqual({ type: 'answer', yes: true })
    socket.receive(invited({ a: 'yes', c: 'no' }))
    expect(screen.getByRole('status')).toHaveTextContent('Wachten tot iedereen heeft geantwoord')
    expect(rows()).toEqual([
      'Anna – jij – uitgenodigd',
      'Bas – nodigt uit',
      'Cor – uitnodiging afgeslagen',
    ])
  })

  it('says no', async () => {
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    socket.receive({
      ...house([
        { id: 'a', name: 'Anna', shape: 'heart', status: 'invited' },
        { id: 'b', name: 'Bas', shape: 'star', status: 'inviting' },
      ]),
      invitation: {
        from: 'b',
        field: { width: 3, height: 3, winLength: 3 },
        people: [{ id: 'a', answer: 'open' }],
      },
    })
    await user.click(screen.getByRole('button', { name: 'Nee, dank je' }))
    expect(socket.sent.at(-1)).toEqual({ type: 'answer', yes: false })
  })

  it('goes to the room once it is made, after saying yes', async () => {
    const { sockets } = setup()
    await enter()
    const socket = await connected(sockets)
    const members: HouseState['members'] = [
      { id: 'a', name: 'Anna', shape: 'heart', status: 'inviting' },
      { id: 'b', name: 'Bas', shape: 'star', status: 'invited' },
    ]
    socket.receive({
      ...house(members),
      invitation: {
        from: 'a',
        field: { width: 3, height: 3, winLength: 3 },
        people: [{ id: 'b', answer: 'yes' }],
      },
    })
    // In between, the invitation is over and the room not made yet.
    socket.receive(house(members.map((member) => ({ ...member, status: 'free' }))))
    expect(window.location.pathname).toBe('/')
    socket.receive({
      ...house(members.map((member) => ({ ...member, status: 'playing' }))),
      room: 'BCDF',
    })
    expect(window.location.pathname).toBe('/kamer/BCDF')
  })

  it('leads back to the game when somebody comes into the house while playing', async () => {
    const { sockets } = setup()
    await enter()
    const socket = await connected(sockets)
    socket.receive({
      ...house([{ id: 'a', name: 'Anna', shape: 'heart', status: 'playing' }]),
      room: 'BCDF',
    })
    expect(window.location.pathname).toBe('/')
    expect(screen.getByRole('link', { name: 'Naar je spel' })).toHaveAttribute(
      'href',
      '/kamer/BCDF',
    )
  })

  it('says so when the invitation is off, until the next thing you do', async () => {
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    socket.receive(house([free('a', 'Anna', 'heart'), free('b', 'Bas', 'star')]))
    socket.receive({ type: 'error', error: 'invitation-off' })
    socket.receive(house([free('a', 'Anna', 'heart'), free('b', 'Bas', 'star')]))
    expect(screen.getByRole('alert')).toHaveTextContent('Er speelt niemand mee')
    await user.click(screen.getByRole('button', { name: 'hart' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

const peopleRegion = (name = 'Wie er is') => within(screen.getByRole('region', { name }))

describe('the people you can do something with', () => {
  const scrollIntoView = vi.fn()
  beforeEach(() => {
    // jsdom has no scrolling to an element.
    Element.prototype.scrollIntoView = scrollIntoView
  })
  afterEach(() => {
    scrollIntoView.mockReset()
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  const person = (
    id: string,
    name: string,
    shape?: HouseMember['shape'],
    status: HouseMember['status'] = 'free',
  ): HouseMember => ({ id, name, ...(shape ? { shape } : {}), status })
  const anna = person('a', 'Anna', 'heart')
  const bas = person('b', 'Bas', 'star')
  const cor = person('c', 'Cor')
  const dirk = person('d', 'Dirk', 'moon', 'playing')

  const row = (name: string) => screen.getByRole('button', { name: `Acties voor ${name}` })
  const rows = () => peopleRegion().queryAllByRole('button', { expanded: false })
  const actions = () =>
    peopleRegion()
      .queryAllByRole('button')
      .filter((button) => !button.hasAttribute('aria-expanded'))
      .map((button) => button.textContent)

  async function inHouse(members: HouseMember[]) {
    const { sockets, deps } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    socket.receive(house(members))
    return { user, socket, sockets, deps }
  }

  it('makes a row of everybody else who is free, and of nobody else', async () => {
    await inHouse([
      anna,
      bas,
      cor,
      dirk,
      person('e', 'Eva', 'bolt', 'invited'),
      person('f', 'Fie', 'fort', 'inviting'),
      { ...person('g', 'Bas'), number: 2 },
    ])
    expect(rows().map((button) => button.getAttribute('aria-label'))).toEqual([
      'Acties voor Bas',
      'Acties voor Cor',
      'Acties voor Bas (2)',
    ])
    // The name and the status are heard too, and the text is as it was.
    expect(row('Bas')).toHaveAccessibleDescription('Bas – vrij')
    expect(row('Cor')).toHaveAccessibleDescription('Cor – kiest nog – vrij')
    expect(row('Bas')).toHaveTextContent(/^Bas – vrij$/)
    expect(
      peopleRegion()
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Anna – jij – vrij',
      'Bas – vrij',
      'Cor – kiest nog – vrij',
      'Dirk – speelt',
      'Eva – uitgenodigd',
      'Fie – nodigt uit',
      'Bas (2) – kiest nog – vrij',
    ])
    expect(actions()).toEqual([])
  })

  it('opens one row at a time, with the keyboard too, and closes the open one when pressed', async () => {
    const { user } = await inHouse([anna, bas, person('c', 'Cor', 'moon')])
    await user.click(row('Bas'))
    expect(row('Bas')).toHaveAttribute('aria-expanded', 'true')
    expect(actions()).toEqual(['Uitnodigen', 'Uit het huis halen'])
    expect(screen.getByRole('button', { name: 'Uitnodigen' })).toHaveClass('button-primary')
    expect(screen.getByRole('button', { name: 'Uit het huis halen' })).not.toHaveClass(
      'button-primary',
    )
    await user.click(row('Cor'))
    expect(row('Bas')).toHaveAttribute('aria-expanded', 'false')
    expect(row('Cor')).toHaveAttribute('aria-expanded', 'true')
    expect(actions()).toHaveLength(2)
    await user.click(row('Cor'))
    expect(actions()).toEqual([])

    row('Bas').focus()
    await user.keyboard('{Enter}')
    expect(row('Bas')).toHaveAttribute('aria-expanded', 'true')
    await user.keyboard(' ')
    expect(row('Bas')).toHaveAttribute('aria-expanded', 'false')
    await user.tab()
    expect(row('Cor')).toHaveFocus()
  })

  it('closes a row when its person stops being free or leaves, and keeps it closed', async () => {
    const { user, socket } = await inHouse([anna, bas])
    await user.click(row('Bas'))
    // Something else changes: the row stays open.
    socket.receive(house([anna, bas, cor]))
    expect(row('Bas')).toHaveAttribute('aria-expanded', 'true')
    socket.receive(house([anna, { ...bas, status: 'invited' }, cor]))
    expect(screen.queryByRole('button', { name: 'Acties voor Bas' })).not.toBeInTheDocument()
    expect(actions()).toEqual([])
    socket.receive(house([anna, bas, cor]))
    expect(row('Bas')).toHaveAttribute('aria-expanded', 'false')

    await user.click(row('Bas'))
    socket.receive(house([anna, cor]))
    socket.receive(house([anna, bas, cor]))
    expect(row('Bas')).toHaveAttribute('aria-expanded', 'false')
    expect(actions()).toEqual([])
  })

  it.each([
    ['they have no shape', [anna, person('b', 'Bas')]],
    ['you have no shape', [person('a', 'Anna'), bas]],
    ['you are not free', [{ ...anna, status: 'playing' as const }, bas]],
  ])('offers only to take somebody out when %s', async (_, members) => {
    const { user } = await inHouse(members)
    await user.click(row('Bas'))
    expect(actions()).toEqual(['Uit het huis halen'])
  })

  it('ticks the person you invite in the form and takes you there, sending nothing', async () => {
    const { user, socket } = await inHouse([anna, bas, person('c', 'Cor', 'moon')])
    const form = screen.getByRole('form', { name: 'Een spel beginnen' })
    const box = (name: string) => within(form).getByRole('checkbox', { name })
    await user.click(box('Cor'))
    const sent = socket.sent.length
    await user.click(row('Bas'))
    await user.click(screen.getByRole('button', { name: 'Uitnodigen' }))
    expect(box('Bas')).toBeChecked()
    expect(box('Bas')).toHaveFocus()
    expect(box('Cor')).toBeChecked()
    expect(row('Bas')).toHaveAttribute('aria-expanded', 'false')
    expect(scrollIntoView.mock.contexts[0]).toBe(form)
    expect(socket.sent).toHaveLength(sent)

    // Somebody ticked already stays ticked.
    await user.click(row('Cor'))
    await user.click(screen.getByRole('button', { name: 'Uitnodigen' }))
    expect(box('Cor')).toBeChecked()
    expect(box('Cor')).toHaveFocus()

    await user.click(within(form).getByRole('button', { name: 'Nodig uit' }))
    expect(socket.sent.at(-1)).toMatchObject({ type: 'invite', people: ['c', 'b'] })
  })

  it('puts away "Kies wie er meespeelt" when it ticks somebody', async () => {
    const { user } = await inHouse([anna, bas])
    await user.click(screen.getByRole('button', { name: 'Nodig uit' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Kies wie er meespeelt.')
    await user.click(row('Bas'))
    await user.click(screen.getByRole('button', { name: 'Uitnodigen' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('ticks no more people than the form allows, and goes to the title of the form', async () => {
    const shapes = [
      'star',
      'moon',
      'bolt',
      'fort',
      'circle',
      'cross',
      'square',
      'triangle',
      'diamond',
      'oval',
      'anchor',
      'drop',
    ] as const
    const others = shapes.map((shape, index) =>
      person(`p${index.toString()}`, `P${index.toString()}`, shape),
    )
    const { user } = await inHouse([anna, ...others])
    const form = within(screen.getByRole('form', { name: 'Een spel beginnen' }))
    // A big field takes twelve: the one who invites and eleven others.
    await user.click(form.getByRole('button', { name: /^Groot/ }))
    const boxes = form.getAllByRole('checkbox')
    for (const box of boxes.slice(0, 11)) await user.click(box)
    await user.click(row('P11'))
    await user.click(screen.getByRole('button', { name: 'Uitnodigen' }))
    expect(boxes[11]).not.toBeChecked()
    expect(boxes.filter((box) => (box as HTMLInputElement).checked)).toHaveLength(11)
    expect(form.getByRole('heading', { name: 'Een spel beginnen' })).toHaveFocus()

    // Somebody ticked already can still be gone to.
    await user.click(row('P3'))
    await user.click(screen.getByRole('button', { name: 'Uitnodigen' }))
    expect(boxes[3]).toBeChecked()
    expect(boxes[3]).toHaveFocus()
  })

  it('takes somebody out at once, and goes to "Wie er is"', async () => {
    const { user, socket } = await inHouse([anna, bas])
    await user.click(row('Bas'))
    await user.click(screen.getByRole('button', { name: 'Uit het huis halen' }))
    expect(socket.sent.at(-1)).toEqual({ type: 'remove', id: 'b' })
    expect(screen.getByRole('heading', { name: 'Wie er is' })).toHaveFocus()
    expect(row('Bas')).toHaveAttribute('aria-expanded', 'false')
    socket.receive(house([anna]))
    expect(peopleRegion().getAllByRole('listitem')).toHaveLength(1)
  })
})

function showPage(visibility: DocumentVisibilityState) {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(visibility)
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

/** Waits a long while, loses and finds the network, and puts the page away and back. */
async function waitAround() {
  await act(() => vi.advanceTimersByTimeAsync(60_000))
  await act(async () => {
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
  })
  showPage('hidden')
  showPage('visible')
  await act(() => vi.advanceTimersByTimeAsync(60_000))
}

describe('being taken out of the house', () => {
  const members: HouseState['members'] = [
    { id: 'a', name: 'Anna', shape: 'heart', status: 'free' },
    { id: 'b', name: 'Bas', shape: 'star', status: 'free' },
  ]

  afterEach(() => {
    vi.useRealTimers()
  })

  it('says so, with only the way back to the start', async () => {
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    socket.receive(house(members))
    // In the middle of doing things: a row open, somebody ticked.
    await user.click(screen.getByRole('checkbox', { name: 'Bas' }))
    await user.click(screen.getByRole('button', { name: 'Acties voor Bas' }))
    expect(getLastHouse()).toBe('123456')
    socket.closeFromServer(4403)
    expect(screen.getByRole('alert')).toHaveTextContent('Je bent uit het huis gehaald.')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Terug naar het begin',
    ])
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(getLastHouse()).toBeNull()
  })

  it('does not come back by itself', async () => {
    const { sockets, deps } = setup()
    await enter()
    const socket = await connected(sockets)
    socket.receive(house(members))
    vi.useFakeTimers()
    socket.closeFromServer(4403)
    await waitAround()
    expect(sockets).toHaveLength(1)
    expect(deps.api.houseExists).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('alert')).toHaveTextContent('Je bent uit het huis gehaald.')
    expect(getLastHouse()).toBeNull()
  })

  it('is not what a lost connection does: that does come back', async () => {
    const { sockets } = setup()
    await enter()
    const socket = await connected(sockets)
    socket.receive(house(members))
    vi.useFakeTimers()
    socket.closeFromServer(1006)
    await waitAround()
    expect(sockets.length).toBeGreaterThan(1)
    expect(getLastHouse()).toBe('123456')
  })

  it('leaves another house this browser remembers alone', async () => {
    const { sockets } = setup()
    await enter()
    const socket = await connected(sockets)
    socket.receive(house(members))
    // Another tab went into another house since.
    setLastHouse('654321')
    socket.closeFromServer(4403)
    expect(getLastHouse()).toBe('654321')
  })
})

describe.each([
  {
    language: 'en',
    title: 'Who are you?',
    enter: 'Come in',
    people: 'Who is here',
    rows: ['Anna – you – free', 'Bas – still choosing – free'],
    invite: 'Start a game',
    invited: 'Bas invites you',
    yes: 'Play',
    no: 'No, thanks',
    invitedRows: ['Anna – you – invited', 'Bas – inviting', 'Cor – also invited'],
    actionsFor: 'Actions for Bas',
    inviteOne: 'Invite',
    remove: 'Remove from the house',
    removed: 'You have been removed from the house.',
    back: 'Back to the start',
    inviteButton: 'Invite',
    bigger: /^Bigger/,
    classic: /^Classic/,
    limit: 'This field takes at most 3 players.',
    world: 'World',
    maps: 'Map',
    asia: 'Asia 48 countries',
    invitedWorld: 'Bas invites you to a world in Asia',
    worldBody: /To a world in Asia on/,
    worldLimit: 'A world in Asia takes at most 8 players.',
    worldWaits: /the world starts/,
    botTaken: 'cross, taken by Bot 1',
  },
  {
    language: 'fy',
    title: 'Wa bisto?',
    enter: 'Kom deryn',
    people: 'Wa’t der is',
    rows: ['Anna – do – frij', 'Bas – kiest noch – frij'],
    invite: 'In spul begjinne',
    invited: 'Bas noeget dy út',
    yes: 'Doch mei',
    no: 'Nee, tankewol',
    invitedRows: ['Anna – do – útnoege', 'Bas – noeget út', 'Cor – ek útnoege'],
    actionsFor: 'Aksjes foar Bas',
    inviteOne: 'Útnoegje',
    remove: 'Út it hûs helje',
    removed: 'Do bist út it hûs helle.',
    back: 'Werom nei it begjin',
    inviteButton: 'Noegje út',
    bigger: /^Grutter/,
    classic: /^Klassyk/,
    limit: 'Op dit fjild kinne op syn meast 3 spilers.',
    world: 'Wrâld',
    maps: 'Kaart',
    asia: 'Aazje 48 lannen',
    invitedWorld: 'Bas noeget dy út foar in wrâld yn Aazje',
    worldBody: /Foar in wrâld yn Aazje op/,
    worldLimit: 'In wrâld yn Aazje hat op syn heechst 8 spilers.',
    worldWaits: /begjint de wrâld/,
    botTaken: 'krús, fan Bot 1',
  },
] as const)(
  'the house in $language',
  ({
    language,
    title,
    enter: button,
    people,
    rows,
    invite,
    invited,
    yes,
    no,
    invitedRows,
    actionsFor,
    inviteOne,
    remove,
    removed,
    back,
    inviteButton,
    bigger,
    classic,
    limit,
    world,
    maps,
    asia,
    invitedWorld,
    worldBody,
    worldLimit,
    worldWaits,
    botTaken,
  }) => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it('offers what can be done with somebody, and says when you are removed', async () => {
      setLanguage(language)
      setName('Anna')
      const { sockets } = setup()
      const user = userEvent.setup()
      await user.click(screen.getByRole('button', { name: button }))
      const socket = await connected(sockets)
      socket.receive(
        house([
          { id: 'a', name: 'Anna', shape: 'heart', status: 'free' },
          { id: 'b', name: 'Bas', shape: 'star', status: 'free' },
          { id: 'c', name: 'Cor', shape: 'moon', status: 'playing' },
        ]),
      )
      const list = within(screen.getByRole('region', { name: people }))
      expect(list.getAllByRole('button')).toHaveLength(1)
      await user.click(list.getByRole('button', { name: actionsFor }))
      expect(list.getByRole('button', { name: inviteOne })).toBeVisible()
      expect(list.getByRole('button', { name: remove })).toBeVisible()
      expect(dutchLeaks(language)).toEqual([])
      vi.useFakeTimers()
      socket.closeFromServer(4403)
      expect(screen.getByRole('alert')).toHaveTextContent(removed)
      expect(screen.getByRole('link', { name: back })).toBeVisible()
      expect(screen.queryByRole('button')).not.toBeInTheDocument()
      expect(dutchLeaks(language)).toEqual([])
      // And stays out: no new connection.
      await waitAround()
      expect(sockets).toHaveLength(1)
      expect(screen.getByRole('alert')).toHaveTextContent(removed)
    })

    it('says everything in the language', async () => {
      setLanguage(language)
      setName('Anna')
      const { sockets } = setup()
      expect(screen.getByRole('heading', { name: title })).toBeVisible()
      expect(dutchLeaks(language)).toEqual([])
      await userEvent.setup().click(screen.getByRole('button', { name: button }))
      const socket = await connected(sockets)
      socket.receive(
        house([
          { id: 'a', name: 'Anna', shape: 'heart', status: 'free' },
          { id: 'b', name: 'Bas', status: 'free' },
        ]),
      )
      const list = within(screen.getByRole('region', { name: people }))
      expect(list.getAllByRole('listitem').map((item) => item.textContent)).toEqual(rows)
      expect(dutchLeaks(language)).toEqual([])
    })

    it('shows the shapes of bots between two rounds as taken, in the language', async () => {
      setLanguage(language)
      setName('Anna')
      const { sockets } = setup()
      await userEvent.setup().click(screen.getByRole('button', { name: button }))
      const socket = await connected(sockets)
      socket.receive({
        ...house([
          { id: 'a', name: 'Anna', status: 'free' },
          { id: 'b', name: 'Bas', shape: 'star', status: 'free' },
        ]),
        between: [['cross', 'circle']],
      })
      expect(screen.getByRole('button', { name: botTaken })).toBeDisabled()
      expect(dutchLeaks(language)).toEqual([])
    })

    it('says how many players the field takes, in the language', async () => {
      setLanguage(language)
      setName('Anna')
      const { sockets } = setup()
      const user = userEvent.setup()
      await user.click(screen.getByRole('button', { name: button }))
      const socket = await connected(sockets)
      socket.receive(
        house([
          { id: 'a', name: 'Anna', shape: 'heart', status: 'free' },
          { id: 'b', name: 'Bas', shape: 'star', status: 'free' },
          { id: 'c', name: 'Cor', shape: 'moon', status: 'free' },
          { id: 'd', name: 'Dirk', shape: 'bolt', status: 'free' },
        ]),
      )
      const form = within(screen.getByRole('form', { name: invite }))
      await user.click(form.getByRole('button', { name: bigger }))
      for (const box of form.getAllByRole('checkbox')) await user.click(box)
      await user.click(form.getByRole('button', { name: classic }))
      await user.click(form.getByRole('button', { name: inviteButton }))
      expect(screen.getByRole('alert')).toHaveTextContent(limit)
      expect(dutchLeaks(language)).toEqual([])
    })

    it('invites and is invited in the language', async () => {
      setLanguage(language)
      setName('Anna')
      const { sockets } = setup()
      await userEvent.setup().click(screen.getByRole('button', { name: button }))
      const socket = await connected(sockets)
      socket.receive(
        house([
          { id: 'a', name: 'Anna', shape: 'heart', status: 'free' },
          { id: 'b', name: 'Bas', shape: 'star', status: 'free' },
        ]),
      )
      expect(screen.getByRole('form', { name: invite })).toBeVisible()
      expect(dutchLeaks(language)).toEqual([])
      socket.receive({
        ...house([
          { id: 'a', name: 'Anna', shape: 'heart', status: 'invited' },
          { id: 'b', name: 'Bas', shape: 'star', status: 'inviting' },
          { id: 'c', name: 'Cor', shape: 'moon', status: 'invited' },
        ]),
        invitation: {
          from: 'b',
          field: { width: 3, height: 3, winLength: 3 },
          people: [
            { id: 'a', answer: 'open' },
            { id: 'c', answer: 'open' },
          ],
        },
      })
      const card = within(screen.getByRole('region', { name: invited }))
      expect(card.getByRole('button', { name: yes })).toBeVisible()
      expect(card.getByRole('button', { name: no })).toBeVisible()
      const list = within(screen.getByRole('region', { name: people }))
      expect(list.getAllByRole('listitem').map((item) => item.textContent)).toEqual(invitedRows)
      expect(dutchLeaks(language)).toEqual([])
    })

    it('invites to a world and is invited to one in the language', async () => {
      setLanguage(language)
      setName('Anna')
      const { sockets } = setup()
      const user = userEvent.setup()
      await user.click(screen.getByRole('button', { name: button }))
      const socket = await connected(sockets)
      const others = [
        'star',
        'moon',
        'bolt',
        'square',
        'diamond',
        'plus',
        'cross',
        'circle',
      ] as const
      socket.receive(
        house([
          { id: 'a', name: 'Anna', shape: 'heart', status: 'free' },
          ...others.map((shape, index) => ({
            id: `p${index.toString()}`,
            name: `Speler ${index.toString()}`,
            shape,
            status: 'free' as const,
          })),
        ]),
      )
      const form = within(screen.getByRole('form', { name: invite }))
      await user.click(form.getByRole('button', { name: bigger }))
      for (const box of form.getAllByRole('checkbox')) await user.click(box)
      await user.click(form.getByRole('button', { name: world }))
      await user.click(
        within(form.getByRole('group', { name: maps })).getByRole('button', { name: asia }),
      )
      await user.click(form.getByRole('button', { name: inviteButton }))
      expect(screen.getByRole('alert')).toHaveTextContent(worldLimit)
      expect(dutchLeaks(language)).toEqual([])

      socket.receive({
        ...house([
          { id: 'a', name: 'Anna', shape: 'heart', status: 'invited' },
          { id: 'b', name: 'Bas', shape: 'star', status: 'inviting' },
        ]),
        invitation: {
          from: 'b',
          field: { width: 7, height: 7, winLength: 5 },
          world: true,
          map: 'asia',
          people: [{ id: 'a', answer: 'open' }],
        },
      })
      const card = within(screen.getByRole('region', { name: invitedWorld }))
      expect(card.getByText(worldBody)).toBeVisible()
      await user.click(card.getByRole('button', { name: yes }))
      socket.receive({
        ...house([
          { id: 'a', name: 'Anna', shape: 'heart', status: 'invited' },
          { id: 'b', name: 'Bas', shape: 'star', status: 'inviting' },
        ]),
        invitation: {
          from: 'b',
          field: { width: 7, height: 7, winLength: 5 },
          world: true,
          people: [{ id: 'a', answer: 'yes' }],
        },
      })
      expect(screen.getByRole('status')).toHaveTextContent(worldWaits)
      expect(dutchLeaks(language)).toEqual([])
    })
  },
)

describe('bots in a game of the house', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  const free = (id: string, name: string, shape: HouseMember['shape']): HouseMember => ({
    id,
    name,
    shape,
    status: 'free',
  })

  const family = () =>
    house([
      free('a', 'Anna', 'heart'),
      free('b', 'Bas', 'star'),
      free('c', 'Cor', 'moon'),
      free('d', 'Dirk', 'bolt'),
    ])

  /** Comes into the house with Bas, Cor and Dirk free, and answers the form. */
  async function form() {
    const { sockets } = setup()
    const user = await enter()
    const socket = await connected(sockets)
    socket.receive(family())
    return {
      user,
      socket,
      form: within(screen.getByRole('form', { name: 'Een spel beginnen' })),
    }
  }

  it('invites with bots: the first free shape of the house, as strong as the last bot', async () => {
    const { user, socket, form: inForm } = await form()
    const bots = within(inForm.getByRole('group', { name: 'Bots' }))
    await user.click(inForm.getByRole('button', { name: /^Groot/ }))
    expect(bots.getByText('Er kunnen er nog 4 bij.')).toBeVisible()
    await user.click(bots.getByRole('button', { name: '+ Bot erbij' }))
    // A single bot is called "Bot", and gets the focus.
    expect(bots.getByRole('button', { name: 'Bot instellen' })).toHaveFocus()
    await user.click(bots.getByRole('button', { name: 'Bot instellen' }))
    await user.click(bots.getByRole('button', { name: /^Moeilijk/ }))
    await user.click(bots.getByRole('button', { name: '+ Bot erbij' }))
    expect(bots.getByRole('button', { name: 'Bot 2 instellen' })).toHaveAccessibleDescription(
      'Moeilijk, Gewoon',
    )
    await user.click(inForm.getByRole('checkbox', { name: 'Bas' }))
    await user.click(inForm.getByRole('button', { name: 'Nodig uit' }))
    expect(socket.sent.at(-1)).toEqual({
      type: 'invite',
      people: ['b'],
      field: { width: 15, height: 15, winLength: 5 },
      // The cross and the circle: nobody in the house has them.
      bots: [
        { level: 'hard', character: 'balanced', shape: 'cross' },
        { level: 'hard', character: 'balanced', shape: 'circle' },
      ],
    })
  })

  it('gives a new bot a shape that no game between two rounds holds', async () => {
    const { user, socket, form: inForm } = await form()
    // A game between two rounds holds the cross for its bot.
    socket.receive({ ...family(), between: [['cross']] })
    const bots = within(inForm.getByRole('group', { name: 'Bots' }))
    await user.click(inForm.getByRole('button', { name: /^Groot/ }))
    await user.click(bots.getByRole('button', { name: '+ Bot erbij' }))
    await user.click(inForm.getByRole('checkbox', { name: 'Bas' }))
    await user.click(inForm.getByRole('button', { name: 'Nodig uit' }))
    expect(socket.sent.at(-1)).toMatchObject({
      bots: [{ shape: 'circle' }],
    })
  })

  it('counts the bots with the people against what the field takes', async () => {
    const { user, form: inForm } = await form()
    const bots = within(inForm.getByRole('group', { name: 'Bots' }))
    // Classic 3 × 3 takes three players: Anna, Bas and a bot.
    await user.click(inForm.getByRole('button', { name: /^Klassiek/ }))
    await user.click(inForm.getByRole('checkbox', { name: 'Bas' }))
    await user.click(bots.getByRole('button', { name: '+ Bot erbij' }))
    expect(bots.getByRole('button', { name: '+ Bot erbij' })).toBeDisabled()
    expect(bots.getByText('Op dit veld kunnen hooguit 3 spelers.')).toBeVisible()
    expect(inForm.getByRole('checkbox', { name: 'Cor' })).toBeDisabled()
    // The only bot can go too; the focus goes to the way to add one.
    await user.click(bots.getByRole('button', { name: 'Bot instellen' }))
    await user.click(bots.getByRole('button', { name: 'Weghalen' }))
    expect(bots.queryByRole('button', { name: /instellen/ })).not.toBeInTheDocument()
    expect(bots.getByRole('button', { name: '+ Bot erbij' })).toHaveFocus()
    expect(inForm.getByRole('checkbox', { name: 'Cor' })).toBeEnabled()
  })

  it('takes four bots at most', async () => {
    const { user, form: inForm } = await form()
    const bots = within(inForm.getByRole('group', { name: 'Bots' }))
    await user.click(inForm.getByRole('button', { name: /^Groot/ }))
    for (let count = 0; count < 4; count++) {
      await user.click(bots.getByRole('button', { name: '+ Bot erbij' }))
    }
    expect(bots.getByRole('button', { name: '+ Bot erbij' })).toBeDisabled()
    expect(bots.getByText('Vier bots is het meeste.')).toBeVisible()
    expect(bots.getByRole('button', { name: 'Bot 4 instellen' })).toBeVisible()
  })

  it('sends nothing with bots alone, says why, and keeps the bots', async () => {
    const { user, socket, form: inForm } = await form()
    const bots = within(inForm.getByRole('group', { name: 'Bots' }))
    const sent = socket.sent.length
    await user.click(bots.getByRole('button', { name: '+ Bot erbij' }))
    await user.click(inForm.getByRole('button', { name: 'Nodig uit' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Nodig ook iemand uit. Bots spelen mee met de familie; alleen tegen bots speel je bij Tegen een bot.',
    )
    expect(socket.sent).toHaveLength(sent)
    expect(bots.getByRole('button', { name: 'Bot instellen' })).toBeVisible()
  })

  it('gives a bot whose shape somebody takes meanwhile the next free shape', async () => {
    const { user, socket, form: inForm } = await form()
    const bots = within(inForm.getByRole('group', { name: 'Bots' }))
    await user.click(bots.getByRole('button', { name: '+ Bot erbij' }))
    // Dirk takes the cross.
    socket.receive(
      house([
        free('a', 'Anna', 'heart'),
        free('b', 'Bas', 'star'),
        free('c', 'Cor', 'moon'),
        free('d', 'Dirk', 'cross'),
      ]),
    )
    await user.click(inForm.getByRole('checkbox', { name: 'Bas' }))
    await user.click(inForm.getByRole('button', { name: 'Nodig uit' }))
    expect(socket.sent.at(-1)).toMatchObject({
      bots: [{ level: 'medium', character: 'balanced', shape: 'circle' }],
    })
  })

  it('has no bots in a world: the countries are its bots', async () => {
    const { user, socket, form: inForm } = await form()
    await user.click(
      within(inForm.getByRole('group', { name: 'Bots' })).getByRole('button', {
        name: '+ Bot erbij',
      }),
    )
    await user.click(inForm.getByRole('button', { name: 'Wereld' }))
    expect(inForm.queryByRole('group', { name: 'Bots' })).not.toBeInTheDocument()
    await user.click(inForm.getByRole('checkbox', { name: 'Bas' }))
    await user.click(inForm.getByRole('button', { name: 'Nodig uit' }))
    expect(socket.sent.at(-1)).toEqual({
      type: 'invite',
      people: ['b'],
      field: { width: 7, height: 7, winLength: 5 },
      world: true,
      map: 'europe',
    })
  })

  it('says how many bots play along in an invitation', async () => {
    const { socket } = await form()
    socket.receive({
      ...house([
        { id: 'a', name: 'Anna', shape: 'heart', status: 'invited' },
        { id: 'b', name: 'Bas', shape: 'star', status: 'inviting' },
      ]),
      invitation: {
        from: 'b',
        field: { width: 7, height: 7, winLength: 5 },
        people: [{ id: 'a', answer: 'open' }],
        bots: 3,
      },
    })
    expect(
      within(screen.getByRole('region', { name: 'Bas nodigt je uit' })).getByText(
        'Voor een spel op 7 × 7, vijf op een rij, met drie bots. Je hebt een minuut om te antwoorden.',
      ),
    ).toBeVisible()
  })
})

describe.each([
  {
    language: 'en',
    enter: 'Come in',
    invite: 'Start a game',
    bots: 'Bots',
    add: '+ Add a bot',
    big: /^Big15/,
    alone:
      'Invite someone too. Bots play along with the family; to play against bots only, go to Against a bot.',
    twelve: 'Twelve players is the most. Untick someone or remove a bot.',
    inviteButton: 'Invite',
    invited: 'Bas invites you',
    body: 'To a game on 7 × 7, five in a row, with one bot. You have a minute to answer.',
    world: 'World',
  },
  {
    language: 'fy',
    enter: 'Kom deryn',
    invite: 'In spul begjinne',
    bots: 'Bots',
    add: '+ Bot derby',
    big: /^Grut15/,
    alone:
      'Noegje ek ien út. Bots spylje mei de famylje mei; allinnich tsjin bots spilest by Tsjin in bot.',
    twelve: 'Tolve spilers is it measte. Helje ien of in bot fuort.',
    inviteButton: 'Noegje út',
    invited: 'Bas noeget dy út',
    body: 'Foar in spul op 7 × 7, fiif op in rige, mei ien bot. Do hast in minút om te antwurdzjen.',
    world: 'Wrâld',
  },
] as const)(
  'bots in the house in $language',
  ({
    language,
    enter: button,
    invite,
    bots,
    add,
    big,
    alone,
    twelve,
    inviteButton,
    invited,
    body,
    world,
  }) => {
    it('has no bots in a world', async () => {
      setLanguage(language)
      setName('Anna')
      const { sockets } = setup()
      const user = userEvent.setup()
      await user.click(screen.getByRole('button', { name: button }))
      const socket = await connected(sockets)
      socket.receive(
        house([
          { id: 'a', name: 'Anna', shape: 'heart', status: 'free' },
          { id: 'b', name: 'Bas', shape: 'star', status: 'free' },
        ]),
      )
      const form = within(screen.getByRole('form', { name: invite }))
      await user.click(
        within(form.getByRole('group', { name: bots })).getByRole('button', { name: add }),
      )
      await user.click(form.getByRole('button', { name: world }))
      expect(form.queryByRole('group', { name: bots })).not.toBeInTheDocument()
      expect(dutchLeaks(language)).toEqual([])
      await user.click(form.getByRole('checkbox', { name: 'Bas' }))
      await user.click(form.getByRole('button', { name: inviteButton }))
      expect(socket.sent.at(-1)).toEqual({
        type: 'invite',
        people: ['b'],
        field: { width: 7, height: 7, winLength: 5 },
        world: true,
        map: 'europe',
      })
    })

    it('adds bots, says what stops them, and shows an invitation with a bot', async () => {
      setLanguage(language)
      setName('Anna')
      const { sockets } = setup()
      const user = userEvent.setup()
      await user.click(screen.getByRole('button', { name: button }))
      const socket = await connected(sockets)
      const shapes = [
        'star',
        'moon',
        'bolt',
        'square',
        'diamond',
        'plus',
        'cross',
        'circle',
        'oval',
      ] as const
      socket.receive(
        house([
          { id: 'a', name: 'Anna', shape: 'heart', status: 'free' },
          ...shapes.map((shape, index) => ({
            id: `p${index.toString()}`,
            name: `P${index.toString()}`,
            shape,
            status: 'free' as const,
          })),
        ]),
      )
      const form = within(screen.getByRole('form', { name: invite }))
      const group = within(form.getByRole('group', { name: bots }))
      await user.click(group.getByRole('button', { name: add }))
      await user.click(form.getByRole('button', { name: inviteButton }))
      expect(screen.getByRole('alert')).toHaveTextContent(alone)
      expect(dutchLeaks(language)).toEqual([])
      // Nine people and two bots make twelve with Anna.
      await user.click(form.getByRole('button', { name: big }))
      for (const box of form.getAllByRole('checkbox')) await user.click(box)
      await user.click(group.getByRole('button', { name: add }))
      expect(group.getByRole('button', { name: add })).toBeDisabled()
      expect(group.getByText(twelve)).toBeVisible()
      expect(dutchLeaks(language)).toEqual([])

      socket.receive({
        ...house([
          { id: 'a', name: 'Anna', shape: 'heart', status: 'invited' },
          { id: 'b', name: 'Bas', shape: 'star', status: 'inviting' },
        ]),
        invitation: {
          from: 'b',
          field: { width: 7, height: 7, winLength: 5 },
          people: [{ id: 'a', answer: 'open' }],
          bots: 1,
        },
      })
      expect(within(screen.getByRole('region', { name: invited })).getByText(body)).toBeVisible()
      expect(dutchLeaks(language)).toEqual([])
    })
  },
)

describe.each([
  {
    language: 'nl',
    enter: 'Kom binnen',
    form: 'Een spel beginnen',
    big: /^Groter/,
    on: 'Aan',
    send: 'Nodig uit',
    said: 'Met bom en gum',
  },
  {
    language: 'en',
    enter: 'Come in',
    form: 'Start a game',
    big: /^Big15/,
    on: 'On',
    send: 'Invite',
    said: 'With bomb and eraser',
  },
  {
    language: 'fy',
    enter: 'Kom deryn',
    form: 'In spul begjinne',
    big: /^Grut15/,
    on: 'Oan',
    send: 'Noegje út',
    said: 'Mei bom en gom',
  },
] as const)('bom en gum in the house in $language', (text) => {
  it('invites with it and says so to the inviter and the invited', async () => {
    setLanguage(text.language)
    setName('Anna')
    const { sockets } = setup()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: text.enter }))
    const socket = await connected(sockets)
    const members = [
      { id: 'a', name: 'Anna', shape: 'heart', status: 'free' },
      { id: 'b', name: 'Bas', shape: 'star', status: 'free' },
    ] satisfies HouseState['members']
    socket.receive(house(members))
    const form = within(screen.getByRole('form', { name: text.form }))
    await user.click(form.getByRole('button', { name: text.big }))
    await user.click(form.getByRole('button', { name: text.on }))
    await user.click(form.getByRole('checkbox', { name: 'Bas' }))
    await user.click(form.getByRole('button', { name: text.send }))
    expect(socket.sent.at(-1)).toMatchObject({ type: 'invite', tools: true })

    const invitation = {
      from: 'b',
      field: { width: 15, height: 15, winLength: 5 },
      tools: true as const,
      people: [
        { id: 'b', answer: 'yes' as const },
        { id: 'a', answer: 'open' as const },
      ],
    }
    socket.receive({ ...house(members), invitation })
    expect(screen.getByText(text.said)).toBeVisible()
    socket.receive({
      ...house(members),
      invitation: {
        ...invitation,
        people: invitation.people.map((person) => ({ ...person, answer: 'yes' as const })),
      },
    })
    expect(screen.getByText(text.said)).toBeVisible()
    if (text.language !== 'nl') expect(dutchLeaks(text.language)).toEqual([])
  })
})
