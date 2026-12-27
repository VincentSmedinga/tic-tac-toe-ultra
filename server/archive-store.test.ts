import { DatabaseSync } from 'node:sqlite'
import { beforeEach, describe, expect, it } from 'vitest'
import { replayGame } from '../shared/game/index.ts'
import { gameSummarySchema, storedGameSchema } from '../shared/protocol.ts'
import { computeOwnStats, computeStats } from '../shared/stats.ts'
import { worldListSchema } from '../shared/world-protocol.ts'
import type { WorldSummary } from '../shared/world-protocol.ts'
import { ArchiveStore, HOUSE_GAMES, MAX_WORLDS } from './archive-store.ts'
import type { NewGame, Sql } from './archive-store.ts'

// This file runs on Node, with its built-in SQLite standing in for the Durable Object's.
// (It is the one test in server/ that is checked with Node's types: see tsconfig.node.json.)

function sqlOver(database: DatabaseSync): Sql {
  return {
    exec: (query, ...bindings) => {
      const statement = database.prepare(query)
      const rows = /^\s*SELECT/i.test(query)
        ? statement.all(...bindings)
        : (statement.run(...bindings), [])
      return { toArray: () => rows }
    },
  }
}

const WON: NewGame = {
  id: 'abcdefghijklmnop',
  config: { width: 3, height: 3, winLength: 3, players: ['X', 'O'] },
  moves: [
    { player: 'X', x: 0, y: 0 },
    { player: 'O', x: 0, y: 1 },
    { player: 'X', x: 1, y: 0 },
    { player: 'O', x: 1, y: 1 },
    { player: 'X', x: 2, y: 0 },
  ],
  players: [{ id: 'X', name: 'Anna' }, { id: 'O' }],
  result: { kind: 'won', winner: 'X' },
  owners: [
    { token: 'hash-x', player: 'X' },
    { token: 'hash-o', player: 'O' },
  ],
}

describe('the archive store', () => {
  let store: ArchiveStore
  let database: DatabaseSync
  beforeEach(() => {
    database = new DatabaseSync(':memory:')
    store = new ArchiveStore(sqlOver(database))
  })

  it('reads a saved game back, the same and with the time it ended', () => {
    store.save(WON, 1_700_000_000_000)
    expect(store.get(WON.id)).toEqual({
      id: WON.id,
      finishedAt: 1_700_000_000_000,
      config: WON.config,
      moves: WON.moves,
      players: WON.players,
      result: WON.result,
    })
  })

  it('keeps the outline of a game, also in the list of a browser', () => {
    const config = { ...WON.config, width: 9, height: 9, winLength: 5, outline: 'plus' as const }
    store.save({ ...WON, config }, 1)
    expect(store.get(WON.id)?.config).toEqual(config)
    expect(store.list('hash-x', 1).games[0]).toMatchObject({ width: 9, outline: 'plus' })
  })

  it('keeps when the game started, so that its duration is known', () => {
    store.save({ ...WON, id: 'started-started-', startedAt: 1_699_999_990_000 }, 1_700_000_000_000)
    const game = store.get('started-started-')
    expect(game?.startedAt).toBe(1_699_999_990_000)
    expect((game?.finishedAt ?? 0) - (game?.startedAt ?? 0)).toBe(10_000)
  })

  it('keeps a game without a start, as it was kept before, and does not make one up', () => {
    store.save(WON, 1)
    expect(store.get(WON.id)).not.toHaveProperty('startedAt')
  })

  it('reads back a game the engine can replay without errors', () => {
    store.save(WON, 1)
    const game = store.get(WON.id)
    if (!game) throw new Error('the game was not kept')
    expect(storedGameSchema.safeParse(game).success).toBe(true)
    const replayed = replayGame(game.config, game.moves)
    expect(replayed.ok && replayed.state.status).toMatchObject({ kind: 'won', winner: 'X' })
  })

  it('knows no game it was not given, and keeps nothing under another id', () => {
    store.save(WON, 1)
    expect(store.get('zzzzzzzzzzzzzzzz')).toBeNull()
  })

  it('keeps a game once, however often it is saved', () => {
    store.save(WON, 1)
    store.save(WON, 2)
    expect(store.get(WON.id)?.finishedAt).toBe(1)
    const rows = database.prepare('SELECT COUNT(*) AS n FROM games').get()
    expect(rows).toEqual({ n: 1 })
  })

  it('keeps a drawn game', () => {
    const draw: NewGame = { ...WON, id: 'drawdrawdrawdraw', result: { kind: 'draw' } }
    store.save(draw, 5)
    expect(store.get(draw.id)?.result).toEqual({ kind: 'draw' })
  })

  it('writes down who sat at the game, once each, and never in the game itself', () => {
    store.save({ ...WON, owners: [...WON.owners, { token: 'hash-x', player: 'O' }] }, 7)
    const owners = database.prepare('SELECT owner FROM players ORDER BY owner').all()
    expect(owners).toEqual([{ owner: 'hash-o' }, { owner: 'hash-x' }])
    const data = database.prepare('SELECT data FROM games').get()
    expect(JSON.stringify(data)).not.toContain('hash-')
  })

  it('does not read a game that was damaged in storage', () => {
    store.save(WON, 1)
    database.prepare('UPDATE games SET data = \'{"id":1}\'').run()
    expect(store.get(WON.id)).toBeNull()
  })

  it('does not read a game whose JSON is broken, instead of failing', () => {
    store.save(WON, 1)
    database.prepare('UPDATE games SET data = \'{"id":\'').run()
    expect(store.get(WON.id)).toBeNull()
  })

  it('skips a broken game in a list and still lists the others', () => {
    store.save({ ...WON, id: 'broken-broken-br', owners: ['hash-x'] }, 1)
    store.save({ ...WON, id: 'fine-fine-fine-f', owners: ['hash-x'] }, 2)
    database.prepare("UPDATE games SET data = 'not json' WHERE id = 'broken-broken-br'").run()
    expect(store.list('hash-x', 10).games.map(({ id }) => id)).toEqual(['fine-fine-fine-f'])
  })

  it('can be opened again on the same storage', () => {
    store.save(WON, 1)
    const again = new ArchiveStore(sqlOver(database))
    expect(again.get(WON.id)?.id).toBe(WON.id)
  })

  describe("one browser's games", () => {
    const TWO: NewGame = {
      ...WON,
      players: [{ id: 'cross' }, { id: 'circle' }],
      config: { ...WON.config, players: ['cross', 'circle'] },
      result: { kind: 'won', winner: 'circle' },
    }

    it('knows which player each owner was', () => {
      store.save(
        {
          ...TWO,
          owners: [
            { token: 'hash-o', player: 'circle' },
            { token: 'hash-x', player: 'cross' },
          ],
        },
        1,
      )
      expect(store.ownGames('hash-x').map(({ player }) => player)).toEqual(['cross'])
      expect(store.ownGames('hash-o').map(({ player }) => player)).toEqual(['circle'])
      expect(store.ownGames('hash-x')[0]?.game.id).toBe(WON.id)
      expect(store.ownGames('hash-nobody')).toEqual([])
    })

    it('takes plain tokens, as a room queued them before bots, in the order of the players', () => {
      store.save({ ...TWO, owners: ['hash-x', 'hash-o'] }, 1)
      expect(store.ownGames('hash-x').map(({ player }) => player)).toEqual(['cross'])
      expect(store.ownGames('hash-o').map(({ player }) => player)).toEqual(['circle'])
    })

    it('does not guess when plain tokens and the players do not line up', () => {
      store.save({ ...TWO, owners: ['hash-x'] }, 1)
      expect(store.ownGames('hash-x').map(({ player }) => player)).toEqual([null])
    })

    it('lists a game once for a browser that sat twice, as the first seat', () => {
      store.save(
        {
          ...TWO,
          owners: [
            { token: 'hash-x', player: 'cross' },
            { token: 'hash-x', player: 'circle' },
          ],
        },
        1,
      )
      expect(store.ownGames('hash-x').map(({ player }) => player)).toEqual(['cross'])
    })

    describe('a game with a bot', () => {
      const BOT = { level: 'hard', character: 'attacker' } as const
      /** Anna (cross) and Bram (heart) against a bot (circle), which plays second. */
      function withBot(id: string, result: NewGame['result']): NewGame {
        return {
          ...TWO,
          id,
          config: { ...TWO.config, players: ['cross', 'circle', 'heart'] },
          players: [{ id: 'cross', name: 'Anna' }, { id: 'circle', ai: BOT }, { id: 'heart' }],
          result,
          owners: [
            { token: 'hash-anna', player: 'cross' },
            { token: 'hash-bram', player: 'heart' },
          ],
        }
      }

      it('reads the bot back as a bot, with its level and character', () => {
        store.save(withBot('with-bot-with-bo', { kind: 'draw' }), 1)
        expect(store.get('with-bot-with-bo')?.players[1]).toEqual({ id: 'circle', ai: BOT })
        expect(store.list('hash-anna', 10).games[0]?.players[1]).toEqual({ id: 'circle', ai: BOT })
        expect(store.all()[0]?.players[1]).toEqual({ id: 'circle', ai: BOT })
      })

      it('stores nothing about the bot in the players table', () => {
        store.save(withBot('with-bot-with-bo', { kind: 'draw' }), 1)
        const rows = database
          .prepare('SELECT owner, player_id FROM players ORDER BY owner')
          .all()
          .map((row) => ({ ...row }))
        expect(rows).toEqual([
          { owner: 'hash-anna', player_id: 'cross' },
          { owner: 'hash-bram', player_id: 'heart' },
        ])
      })

      it('gives every person their result, as GET /api/stats/mine counts it', () => {
        store.save(withBot('anna-wins-anna-w', { kind: 'won', winner: 'cross' }), 1)
        store.save(withBot('bram-wins-bram-w', { kind: 'won', winner: 'heart' }), 2)
        store.save(withBot('bot-wins-bot-win', { kind: 'won', winner: 'circle' }), 3)
        store.save(withBot('nobody-wins-nobo', { kind: 'draw' }), 4)
        const counted = { games: 4, unknown: 0, drawn: 1 }
        expect(computeOwnStats(store.ownGames('hash-anna'))).toMatchObject({
          ...counted,
          won: 1,
          lost: 2,
          favourite: { shape: 'cross', games: 4 },
        })
        expect(computeOwnStats(store.ownGames('hash-bram'))).toMatchObject({
          ...counted,
          won: 1,
          lost: 2,
          favourite: { shape: 'heart', games: 4 },
        })
      })

      it('never makes an owner of a bot', () => {
        const game = withBot('with-bot-with-bo', { kind: 'draw' })
        store.save({ ...game, owners: [{ token: 'hash-anna', player: 'circle' }] }, 1)
        expect(store.ownGames('hash-anna').map(({ player }) => player)).toEqual([null])
      })
    })

    it('gives the games oldest first and skips one that was damaged', () => {
      store.save({ ...TWO, id: 'second-second-se', owners: ['hash-x', 'hash-o'] }, 20)
      store.save({ ...TWO, id: 'first-first-firs', owners: ['hash-x', 'hash-o'] }, 10)
      store.save({ ...TWO, id: 'broken-broken-br', owners: ['hash-x', 'hash-o'] }, 30)
      database.prepare("UPDATE games SET data = 'not json' WHERE id = 'broken-broken-br'").run()
      expect(store.ownGames('hash-x').map(({ game }) => game.id)).toEqual([
        'first-first-firs',
        'second-second-se',
      ])
    })

    it('takes over players kept before the player was noted, who count as unknown', () => {
      const old = new DatabaseSync(':memory:')
      old.exec(
        'CREATE TABLE games (id TEXT PRIMARY KEY, finished_at INTEGER NOT NULL, data TEXT NOT NULL)',
      )
      old.exec(
        'CREATE TABLE players (owner TEXT NOT NULL, game_id TEXT NOT NULL, finished_at INTEGER NOT NULL, PRIMARY KEY (owner, game_id))',
      )
      old
        .prepare('INSERT INTO games (id, finished_at, data) VALUES (?, ?, ?)')
        .run(WON.id, 5, JSON.stringify({ ...WON, finishedAt: 5, owners: undefined }))
      old.prepare('INSERT INTO players VALUES (?, ?, ?)').run('hash-x', WON.id, 5)
      const upgraded = new ArchiveStore(sqlOver(old))
      expect(upgraded.ownGames('hash-x').map(({ player }) => player)).toEqual([null])
      upgraded.save({ ...TWO, id: 'newer-newer-newe', owners: ['hash-x', 'hash-o'] }, 6)
      expect(new ArchiveStore(sqlOver(old)).ownGames('hash-x').map(({ player }) => player)).toEqual(
        [null, 'cross'],
      )
    })
  })

  describe('counting rooms and rounds', () => {
    it('counts the rooms that were made, each once', () => {
      store.roomMade('room-one', 1, 2)
      store.roomMade('room-one', 2, 2)
      store.roomMade('room-two', 3, 4)
      expect(store.roomCounts()).toEqual({ made: 2, rounds: [] })
    })

    it('counts the rounds of each room that has games, and no more than the games say', () => {
      store.roomMade('room-one', 1, 2)
      store.roomMade('room-two', 1, 2)
      store.roomMade('room-three', 1, 2)
      for (const [id, roomId] of [
        ['game-1-game-1-gam', 'room-one'],
        ['game-2-game-2-gam', 'room-one'],
        ['game-3-game-3-gam', 'room-one'],
        ['game-4-game-4-gam', 'room-two'],
      ] as const) {
        store.save({ ...WON, id, roomId }, 10)
      }
      store.save({ ...WON, id: 'no-room-no-room-n' }, 11)
      const { made, rounds } = store.roomCounts()
      expect(made).toBe(3)
      expect([...rounds].sort()).toEqual([1, 3])
    })

    it('keeps the room next to the game and never in it', () => {
      store.save({ ...WON, roomId: 'room-one' }, 1)
      expect(JSON.stringify(store.get(WON.id))).not.toContain('room-one')
      expect(JSON.stringify(store.all())).not.toContain('room-one')
      expect(JSON.stringify(store.list('hash-x', 10))).not.toContain('room-one')
    })

    it('takes over an archive from before rooms were counted, and opens again', () => {
      const old = new DatabaseSync(':memory:')
      old.exec(
        'CREATE TABLE games (id TEXT PRIMARY KEY, finished_at INTEGER NOT NULL, data TEXT NOT NULL)',
      )
      old
        .prepare('INSERT INTO games (id, finished_at, data) VALUES (?, ?, ?)')
        .run(WON.id, 5, JSON.stringify({ ...WON, finishedAt: 5, owners: undefined }))
      const upgraded = new ArchiveStore(sqlOver(old))
      expect(upgraded.get(WON.id)?.finishedAt).toBe(5)
      upgraded.save({ ...WON, id: 'newer-newer-newe', roomId: 'room-one' }, 6)
      expect(new ArchiveStore(sqlOver(old)).roomCounts()).toEqual({ made: 0, rounds: [1] })
    })
  })

  describe('the games of a house', () => {
    it('keeps the house next to the game, never in it, and lists its games newest first', () => {
      store.save({ ...WON, id: 'house-one-first-', houseId: 'house-one-house-' }, 1)
      store.save({ ...WON, id: 'house-one-second', houseId: 'house-one-house-' }, 3)
      store.save({ ...WON, id: 'house-two-game--', houseId: 'house-two-house-' }, 2)
      store.save({ ...WON, id: 'no-house-game---' }, 4)
      expect(store.houseList('house-one-house-').map(({ id }) => id)).toEqual([
        'house-one-second',
        'house-one-first-',
      ])
      expect(gameSummarySchema.safeParse(store.houseList('house-one-house-')[0]).success).toBe(true)
      const [{ data } = { data: '' }] = database
        .prepare("SELECT data FROM games WHERE id = 'house-one-first-'")
        .all()
      expect(data).not.toContain('house-one-house')
      expect(store.get('house-one-first-')).not.toHaveProperty('houseId')
    })

    it('lists no more than the newest twenty', () => {
      for (let index = 0; index < HOUSE_GAMES + 2; index++) {
        store.save(
          { ...WON, id: `house-game-${index.toString().padStart(5, '0')}`, houseId: 'h' },
          index,
        )
      }
      const listed = store.houseList('h')
      expect(listed).toHaveLength(HOUSE_GAMES)
      expect(listed[0]?.id).toBe(`house-game-${(HOUSE_GAMES + 1).toString().padStart(5, '0')}`)
    })
  })

  describe('a battle of a world', () => {
    /** Anna (cross) wins Belgium from its bot (circle), in the world `world-one-world-`. */
    const BATTLE: NewGame = {
      ...WON,
      id: 'battle-battle-ba',
      config: { ...WON.config, players: ['cross', 'circle'] },
      moves: WON.moves.map((move) => ({
        ...move,
        player: move.player === 'X' ? 'cross' : 'circle',
      })),
      players: [
        { id: 'cross' },
        { id: 'circle', ai: { level: 'easy', character: 'balanced' }, country: 'BEL' },
      ],
      result: { kind: 'won', winner: 'cross' },
      owners: [{ token: 'hash-anna', player: 'cross' }],
      worldId: 'world-one-world-',
    }

    it('is kept with its world next to it, never in it, and its bot with its country', () => {
      store.save(BATTLE, 1)
      const [row] = database.prepare('SELECT world_id, room_id FROM games').all()
      expect({ ...row }).toEqual({ world_id: 'world-one-world-', room_id: null })
      const kept = store.get(BATTLE.id)
      expect(kept?.players[1]).toEqual({
        id: 'circle',
        ai: { level: 'easy', character: 'balanced' },
        country: 'BEL',
      })
      const [{ data } = { data: '' }] = database.prepare('SELECT data FROM games').all()
      expect(data).not.toContain('world-one')
      expect(storedGameSchema.safeParse(kept).success).toBe(true)
    })

    it('says its world when the game is asked for, so that its page can lead there', () => {
      store.save(BATTLE, 1)
      store.save({ ...WON, id: 'not-world-not-wo' }, 2)
      expect(store.get(BATTLE.id)?.worldId).toBe('world-one-world-')
      expect(store.get('not-world-not-wo')).not.toHaveProperty('worldId')
      // Only there: the statistics and the lists read the game as it was kept.
      expect(store.all().every((game) => !('worldId' in game))).toBe(true)
      expect(store.ownGames('hash-anna')[0]?.game).not.toHaveProperty('worldId')
    })

    it('is left out of the games of a browser, which are shown in their world', () => {
      store.save(BATTLE, 1)
      store.save(
        { ...WON, id: 'not-world-not-wo', owners: [{ token: 'hash-anna', player: 'X' }] },
        2,
      )
      expect(store.list('hash-anna', 10).games.map(({ id }) => id)).toEqual(['not-world-not-wo'])
    })

    it('counts in the statistics like every game with a bot', () => {
      store.save(BATTLE, 1)
      const stats = computeStats(store.all(), 2)
      expect(stats).toMatchObject({ games: 1, won: 1, drawn: 0 })
      expect(stats.shapes).toEqual([{ shape: 'cross', games: 1, won: 1, drawn: 0 }])
      expect(computeOwnStats(store.ownGames('hash-anna'))).toMatchObject({ games: 1, won: 1 })
    })

    describe('with helpers', () => {
      const TEAM: NewGame = {
        ...BATTLE,
        id: 'team-team-team-t',
        config: { ...BATTLE.config, helpers: ['cross', 'circle'] },
        players: [
          {
            id: 'cross',
            helper: { country: 'NLD', ai: { level: 'medium', character: 'defender' } },
          },
          {
            id: 'circle',
            ai: { level: 'easy', character: 'balanced' },
            country: 'BEL',
            helper: { country: 'LUX', ai: { level: 'easy', character: 'wild' } },
          },
        ],
        moves: BATTLE.moves.map((move, index) =>
          Math.floor(index / 2) % 2 === 1 ? { ...move, helper: true as const } : move,
        ),
      }

      it('keeps the helper of each side and its bot, and reads them back', () => {
        store.save(TEAM, 1)
        const kept = store.get(TEAM.id)
        expect(kept?.players).toEqual(TEAM.players)
        expect(kept?.config.helpers).toEqual(['cross', 'circle'])
        expect(kept?.moves.filter((move) => move.helper === true)).not.toHaveLength(0)
        expect(storedGameSchema.safeParse(kept).success).toBe(true)
        expect(store.all()[0]?.players).toEqual(TEAM.players)
      })

      it('leaves a battle with helpers out of the games of a browser, as any battle of a world', () => {
        store.save(TEAM, 1)
        expect(store.list('hash-anna', 10).games).toEqual([])
      })

      it('counts a team battle in the statistics like any battle with a bot', () => {
        store.save(TEAM, 1)
        store.save({ ...BATTLE, id: 'alone-alone-alon' }, 2)
        const stats = computeStats(store.all(), 3)
        expect(stats).toMatchObject({ games: 2, won: 2, drawn: 0 })
        expect(computeOwnStats(store.ownGames('hash-anna'))).toMatchObject({ games: 2, won: 2 })
      })

      it('reads a game kept before helpers as it was: no helper anywhere', () => {
        store.save(BATTLE, 1)
        const kept = store.get(BATTLE.id)
        expect(kept?.config).not.toHaveProperty('helpers')
        expect(kept?.players.some((player) => 'helper' in player)).toBe(false)
      })
    })

    it('takes over an archive from before worlds, and opens again', () => {
      const old = new DatabaseSync(':memory:')
      old.exec(
        'CREATE TABLE games (id TEXT PRIMARY KEY, finished_at INTEGER NOT NULL, data TEXT NOT NULL, room_id TEXT)',
      )
      old
        .prepare('INSERT INTO games (id, finished_at, data) VALUES (?, ?, ?)')
        .run(WON.id, 5, JSON.stringify({ ...WON, finishedAt: 5, owners: undefined }))
      new ArchiveStore(sqlOver(old)).save(BATTLE, 6)
      const again = new ArchiveStore(sqlOver(old))
      expect(again.get(WON.id)?.finishedAt).toBe(5)
      expect(again.get(BATTLE.id)?.players[1]?.country).toBe('BEL')
    })
  })

  describe('the worlds of a browser', () => {
    const SOLO: WorldSummary = {
      id: 'world-solo-world',
      map: 'europe',
      field: { width: 7, height: 7, winLength: 5 },
      players: [{ id: '1', shape: 'cross', name: '', country: 'NLD', lives: 3, countries: 1 }],
      owners: { NLD: { kind: 'player', id: '1' }, BEL: { kind: 'bot', country: 'BEL' } },
      status: 'going',
      startedAt: 10,
      endedAt: null,
    }
    const SHARED: WorldSummary = {
      ...SOLO,
      id: 'world-shared-wor',
      players: [
        { id: '1', shape: 'cross', name: 'Anna', country: 'NLD', lives: 3, countries: 1 },
        { id: '2', shape: 'heart', name: 'Bas', country: 'BEL', lives: 2, countries: 1 },
      ],
      owners: { NLD: { kind: 'player', id: '1' }, BEL: { kind: 'player', id: '2' } },
    }
    const ANNA = { token: 'hash-anna', player: '1' }
    const BAS = { token: 'hash-bas', player: '2' }

    it('knows no world of a browser that plays in none', () => {
      store.saveWorld(SOLO, 20, [ANNA])
      expect(store.listWorlds('hash-nobody')).toEqual([])
    })

    it('reads a summary back the same, with which player the browser is and when it changed', () => {
      store.saveWorld(SOLO, 20, [ANNA])
      expect(store.listWorlds('hash-anna')).toEqual([{ ...SOLO, you: '1', changedAt: 20 }])
      expect(worldListSchema.safeParse({ worlds: store.listWorlds('hash-anna') }).success).toBe(
        true,
      )
    })

    it('lists a shared world for each of its players, as the player they are', () => {
      store.saveWorld(SHARED, 20, [ANNA, BAS])
      expect(store.listWorlds('hash-anna').map(({ id, you }) => [id, you])).toEqual([
        [SHARED.id, '1'],
      ])
      expect(store.listWorlds('hash-bas').map(({ id, you }) => [id, you])).toEqual([
        [SHARED.id, '2'],
      ])
    })

    it('lists the world changed last first', () => {
      store.saveWorld(SOLO, 20, [ANNA])
      store.saveWorld(SHARED, 30, [ANNA, BAS])
      expect(store.listWorlds('hash-anna').map(({ id }) => id)).toEqual([SHARED.id, SOLO.id])
      store.saveWorld({ ...SOLO, status: 'won', endedAt: 40 }, 40, [ANNA])
      expect(store.listWorlds('hash-anna').map(({ id, status }) => [id, status])).toEqual([
        [SOLO.id, 'won'],
        [SHARED.id, 'going'],
      ])
    })

    it('keeps one summary per world: the newest, also when an older one comes in late', () => {
      const later = { ...SOLO, players: [{ ...SOLO.players[0], lives: 1, countries: 2 }] }
      store.saveWorld(later as WorldSummary, 30, [ANNA])
      store.saveWorld(SOLO, 20, [ANNA])
      store.saveWorld(later as WorldSummary, 30, [ANNA])
      expect(store.listWorlds('hash-anna')).toEqual([{ ...later, you: '1', changedAt: 30 }])
      expect(database.prepare('SELECT COUNT(*) AS n FROM world_players').get()).toEqual({ n: 1 })
    })

    it('holds the hash it was given and the summary, nothing else of a player', () => {
      store.saveWorld(SHARED, 20, [ANNA, BAS])
      expect(database.prepare('SELECT * FROM world_players ORDER BY owner').all()).toEqual([
        { owner: 'hash-anna', world_id: SHARED.id, player_id: '1' },
        { owner: 'hash-bas', world_id: SHARED.id, player_id: '2' },
      ])
      const [{ data } = { data: '' }] = database.prepare('SELECT data FROM worlds').all()
      expect(data).not.toContain('hash-')
    })

    it('skips a summary that was damaged in storage and still lists the others', () => {
      store.saveWorld(SOLO, 20, [ANNA])
      store.saveWorld(SHARED, 30, [ANNA, BAS])
      database.prepare("UPDATE worlds SET data = 'not json' WHERE id = ?").run(SHARED.id)
      expect(store.listWorlds('hash-anna').map(({ id }) => id)).toEqual([SOLO.id])
    })

    it('lists a summary kept before worlds named their map as Europe, and one in Asia as Asia', () => {
      store.saveWorld(SOLO, 20, [ANNA])
      store.saveWorld({ ...SHARED, map: 'asia' }, 30, [ANNA, BAS])
      store.saveWorld({ ...SOLO, id: 'world-eurasia-wo', map: 'eurasia' }, 40, [ANNA])
      // As a summary was kept before #179: the same JSON without its map.
      const old = Object.fromEntries(Object.entries(SOLO).filter(([key]) => key !== 'map'))
      database.prepare('UPDATE worlds SET data = ? WHERE id = ?').run(JSON.stringify(old), SOLO.id)
      expect(store.listWorlds('hash-anna').map(({ id, map }) => [id, map])).toEqual([
        ['world-eurasia-wo', 'eurasia'],
        [SHARED.id, 'asia'],
        [SOLO.id, 'europe'],
      ])
    })

    it('tells a browser at most a hundred worlds, the ones changed last', () => {
      for (let n = 0; n < MAX_WORLDS + 5; n++) {
        store.saveWorld({ ...SOLO, id: `world${n.toString().padStart(11, '0')}` }, n, [ANNA])
      }
      const listed = store.listWorlds('hash-anna')
      expect(listed).toHaveLength(MAX_WORLDS)
      expect(listed[0]?.changedAt).toBe(MAX_WORLDS + 4)
    })

    it('takes over an archive from before the worlds were listed, and opens again', () => {
      const old = new DatabaseSync(':memory:')
      old.exec(
        'CREATE TABLE games (id TEXT PRIMARY KEY, finished_at INTEGER NOT NULL, data TEXT NOT NULL, room_id TEXT, world_id TEXT)',
      )
      new ArchiveStore(sqlOver(old)).saveWorld(SOLO, 20, [ANNA])
      expect(new ArchiveStore(sqlOver(old)).listWorlds('hash-anna')).toHaveLength(1)
    })
  })

  describe('listing every game', () => {
    it('gives all games oldest first, and skips one that was damaged', () => {
      store.save({ ...WON, id: 'second-second-se' }, 20)
      store.save({ ...WON, id: 'first-first-firs' }, 10)
      store.save({ ...WON, id: 'broken-broken-br' }, 30)
      database.prepare("UPDATE games SET data = 'not json' WHERE id = 'broken-broken-br'").run()
      expect(store.all().map(({ id }) => id)).toEqual(['first-first-firs', 'second-second-se'])
    })

    it('is empty before a game is kept', () => {
      expect(store.all()).toEqual([])
    })

    it('holds no token, hash or owner, so the statistics can never give one away', () => {
      store.save({ ...WON, owners: ['hash-x'] }, 1)
      expect(JSON.stringify(store.all())).not.toContain('hash-')
    })
  })

  describe('listing the games of a player', () => {
    /** A game with an id made from a number, played by these owners at this time. */
    const idOf = (n: number) => n.toString().padStart(16, 'g')
    function save(n: number, owners: string[], finishedAt = n * 1000) {
      store.save({ ...WON, id: idOf(n), owners }, finishedAt)
    }

    it('gives the games the player sat at, newest first, as summaries', () => {
      save(1, ['hash-x'])
      save(2, ['hash-x', 'hash-o'])
      save(3, ['hash-o'])
      const page = store.list('hash-x', 10)
      expect(page.games.map(({ id }) => id)).toEqual([idOf(2), idOf(1)])
      expect(page.games[0]).toEqual({
        id: idOf(2),
        finishedAt: 2000,
        players: WON.players,
        result: WON.result,
        width: 3,
        height: 3,
        moves: 5,
      })
      expect(page.next).toBeUndefined()
    })

    it('is empty for someone who played nothing', () => {
      save(1, ['hash-x'])
      expect(store.list('hash-nobody', 10)).toEqual({ games: [] })
    })

    it('goes through the games a page at a time, until there are no more', () => {
      for (let n = 1; n <= 5; n++) save(n, ['hash-x'])
      const first = store.list('hash-x', 2)
      expect(first.games.map(({ finishedAt }) => finishedAt)).toEqual([5000, 4000])
      expect(first.next).toBeDefined()
      const second = store.list('hash-x', 2, first.next)
      expect(second.games.map(({ finishedAt }) => finishedAt)).toEqual([3000, 2000])
      const third = store.list('hash-x', 2, second.next)
      expect(third.games.map(({ finishedAt }) => finishedAt)).toEqual([1000])
      expect(third.next).toBeUndefined()
    })

    it('has no next page when the last page is exactly full', () => {
      save(1, ['hash-x'])
      save(2, ['hash-x'])
      expect(store.list('hash-x', 2).next).toBeUndefined()
    })

    it('keeps its place when new games are played between two pages', () => {
      for (let n = 1; n <= 3; n++) save(n, ['hash-x'])
      const first = store.list('hash-x', 2)
      save(4, ['hash-x'])
      const second = store.list('hash-x', 2, first.next)
      expect(second.games.map(({ finishedAt }) => finishedAt)).toEqual([1000])
    })

    it('does not skip or repeat games that ended at the same moment', () => {
      for (let n = 1; n <= 5; n++) save(n, ['hash-x'], 7000)
      const seen: string[] = []
      let next: string | undefined
      do {
        const page = store.list('hash-x', 2, next)
        seen.push(...page.games.map(({ id }) => id))
        next = page.next
      } while (next !== undefined)
      expect(seen).toHaveLength(5)
      expect(new Set(seen).size).toBe(5)
    })

    it('starts at the top when the cursor is no cursor', () => {
      save(1, ['hash-x'])
      expect(store.list('hash-x', 10, 'nonsense').games).toHaveLength(1)
    })
  })
})

describe('a game with tools', () => {
  it('is kept, listed and counted like any game', () => {
    const store = new ArchiveStore(sqlOver(new DatabaseSync(':memory:')))
    const config = { width: 7, height: 7, winLength: 5, players: ['X', 'O'], tools: true as const }
    const moves = [
      { player: 'X', x: 0, y: 0 },
      { player: 'O', x: 0, y: 0, kind: 'erase' as const },
      ...[0, 1, 2, 3].flatMap((x) => [
        { player: 'X', x, y: 2 },
        { player: 'O', x, y: 4 },
      ]),
      { player: 'X', x: 4, y: 2 },
    ]
    store.save({ ...WON, config, moves }, 1)
    const kept = store.get(WON.id)
    expect(kept?.config).toEqual(config)
    expect(kept?.moves).toEqual(moves)
    expect(store.list('hash-x', 1).games[0]).toMatchObject({ moves: moves.length })
    if (!kept) throw new Error('the game was not kept')
    const stats = computeStats([kept], 1)
    expect(stats).toMatchObject({ games: 1, won: 1 })
    expect(stats.kinds[0]?.winningCells.filter((count) => count > 0)).toHaveLength(5)
  })
})
