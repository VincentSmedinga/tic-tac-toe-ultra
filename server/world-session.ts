import { applyMove, createGame } from '../shared/game/index.ts'
import type { GameConfig, GameState, Move } from '../shared/game/index.ts'
import type { FieldSettings } from '../shared/room.ts'
import type { StoredPlayer } from '../shared/protocol.ts'
import { WORLD_MAPS } from '../shared/world/maps.ts'
import { COUNTRY_SHAPES, botShapeFor, type ShapeTable } from '../shared/world/shapes.ts'
import {
  createWorld,
  finishBattle,
  helperBot,
  playedLevel,
  playedMap,
  nameSquire,
  startBattle,
  worldPlayersMax,
} from '../shared/world/rules.ts'
import type {
  BattleResult,
  CountryCode,
  Defender,
  Helpers,
  World as WorldState,
  WorldMap,
  WorldPlayer,
} from '../shared/world/rules.ts'
import { DEFAULT_MAP, parseWorldClientMessage } from '../shared/world-protocol.ts'
import type {
  Attack,
  AttackAnswer,
  BattleAnswer,
  Challenge,
  Helper,
  NewWorld,
  SharedWorld,
  WorldErrorCode,
  WorldMapId,
  WorldServerMessage,
  WorldState as WorldStateMessage,
  WorldSummary,
  WorldView,
} from '../shared/world-protocol.ts'
import type { Owner } from './archive-store.ts'
import { EXPIRES_AFTER_MS } from './room-expiry.ts'
import { STAND_IN_AWAY_MS } from './room-logic.ts'
import type { Finished, HouseSeat } from './room-logic.ts'
import type { RoomReport } from './room-session.ts'

/** An attack that was begun and not handed in yet, with who began it. */
export interface OpenAttack extends Attack {
  readonly attacker: string
}

/**
 * A challenge waiting for its defender. Once they said "defend" it is `answered` while the world
 * makes the room, and no minute or going away ends it any more.
 */
export interface WaitingChallenge extends Challenge {
  readonly answered?: true
}

/** A battle between two players, going on in a room the world made (its `room` code). */
export interface Duel {
  /** The id of the challenge it came from. */
  readonly id: string
  readonly country: CountryCode
  readonly attacker: string
  readonly defender: string
  readonly room: string
  /** When the room was made, in milliseconds since 1970: a duel the room never reports on lapses (`DUEL_MS`). */
  readonly since: number
}

/**
 * What a world keeps: its id, its map, the state of the rules, the hashed token of each player and
 * the battles going on, each as the attack of a battle against a bot, a challenge or a duel.
 */
export interface WorldData {
  readonly id: string
  /** The map it is played on; a world from before worlds named their map has none and is Europe. */
  readonly map?: WorldMapId
  readonly world: WorldState
  /** The SHA-256 of each player's token, by player id: a token itself is never kept. */
  readonly tokens: Readonly<Record<string, string>>
  /** At most one per attacker, and only for a battle that is going on (`world.fights`). */
  readonly attacks: readonly OpenAttack[]
  /** The challenges sent and not ended yet; a world from before shared worlds has none. */
  readonly challenges?: readonly WaitingChallenge[]
  /** The battles between two players in a room. */
  readonly duels?: readonly Duel[]
  /** By player id: since when a player who isn't there has had no open socket. */
  readonly away?: Readonly<Record<string, number>>
}

/** A socket of the world: `joined` once it said `join`, and `player` when its token is a player's. */
export interface WorldSocket {
  readonly id: string
  readonly open: boolean
  readonly joined: boolean
  readonly player: string | null
}

/** What a world needs from Cloudflare, so that the session below can be tested without it. */
export interface WorldHost {
  /** The world, or null while none was made with this id. */
  load(): WorldData | null
  save(data: WorldData): void
  /** The time now, in milliseconds since 1970. */
  now(): number
  /** What is kept of a token: its SHA-256, as the archive keeps it. */
  hash(token: string): Promise<string>
  /** A new random id of 16 URL-safe characters, for a game or an attack. */
  newId(): string
  /**
   * Hands a finished battle to the archive, with the hashed token of its player, and tries to keep
   * it before answering; a game the archive couldn't take waits in the world and is tried again.
   * Must not throw.
   */
  archive(id: string, game: Finished): Promise<void>
  /**
   * Hands the archive what a card of this world shows (`summaryOf`), with the hashed token of each
   * player and the player it is, after a change that changed it; the host keeps it until the
   * archive has it. Must not throw.
   */
  summarise(summary: WorldSummary, owners: Owner[]): void
  /** Every socket there is, in any state. */
  sockets(): WorldSocket[]
  /** Remembers that this socket has joined, and whose it is (null: somebody who looks). */
  attach(id: string, player: string | null): void
  send(id: string, message: WorldServerMessage): void
  close(id: string, code: number, reason: string): void
  /** When `wake` has to run next, or null when nothing waits for a time. */
  wakeAt(at: number | null): void
  /**
   * Makes a room for a battle between two players, with these seats (the hashed tokens), the
   * attacker first, on the world's field; its code, or null when it couldn't be made. Must not throw.
   */
  makeRoom(field: FieldSettings, seats: HouseSeat[]): Promise<string | null>
}

interface Refused {
  readonly ok: false
  readonly error: WorldErrorCode
}

/** The id of the one player of a world played alone. */
const SOLO_PLAYER = '1'

/** How long a challenged player has to say "defend". */
export const ANSWER_MS = 60 * 1000

/**
 * How long after its minute an answered challenge may wait for its room: one still waiting then
 * (the world was reset while the room was being made) becomes a battle against a bot.
 */
export const MAKING_ROOM_MS = 60 * 1000

/**
 * How long a battle between two players in a room may go on without the room telling how it ended:
 * as long as an untouched room lasts. Then it lapses, changing nothing, so that a report that never
 * came (a failed call) doesn't keep two players busy for ever.
 */
export const DUEL_MS = EXPIRES_AFTER_MS

/** The socket is for a world that doesn't exist. */
export const CLOSE_UNKNOWN_WORLD = 4404

/**
 * What a world does when somebody asks it something: make it, show it, begin an attack, take a
 * battle in, and, for a shared world, who is there, the challenge and the battles between players.
 * The rules are in `shared/world/rules.ts`; this applies them to what is kept, checks a battle with
 * the engine and hands it to the archive. A world is never deleted.
 */
export class WorldSession {
  private readonly host: WorldHost
  private readonly only: WorldMap | undefined
  private readonly shapes: ShapeTable

  /**
   * Every world is played on the map it names (`WORLD_MAPS`); a test may pass `only`, one map that
   * every world of this session is played on, such as a small hand-made one, with the `shapes` of
   * its countries.
   */
  constructor(host: WorldHost, only?: WorldMap, shapes: ShapeTable = COUNTRY_SHAPES) {
    this.host = host
    this.only = only
    this.shapes = shapes
  }

  /** The map a world is played on: the one it names, and Europe when it names none. */
  private mapOf(map: WorldMapId | undefined): WorldMap {
    return this.only ?? WORLD_MAPS[map ?? DEFAULT_MAP]
  }

  /**
   * Makes a world for one player, who begins in `country` with `shape`. `taken` when this id
   * already has a world (the Worker then tries another), `bad-world` when the rules refuse it.
   */
  async create(
    id: string,
    token: string,
    { map = DEFAULT_MAP, easier, field, country, shape }: NewWorld,
  ): Promise<{ readonly ok: true } | Refused | { readonly ok: false; readonly error: 'taken' }> {
    const hash = await this.host.hash(token)
    if (this.host.load() !== null) return { ok: false, error: 'taken' }
    const made = createWorld(this.mapOf(map), {
      field,
      mapId: map,
      players: [{ id: SOLO_PLAYER, shape, name: '', country }],
      now: this.host.now(),
      easier,
    })
    if (!made.ok) return { ok: false, error: 'bad-world' }
    this.keep({ id, map, world: made.world, tokens: { [SOLO_PLAYER]: hash }, attacks: [] })
    return { ok: true }
  }

  /**
   * Makes a world shared by two players or more (at most `worldPlayersMax` of its map), made by a
   * room for its players: the players are `1`, `2`, … in the order given. Fewer or more players, two
   * with one token, shape or country, or a field too small is `bad-world`; `taken` when this id
   * already has a world.
   */
  async createTogether(
    id: string,
    { map = DEFAULT_MAP, easier, field, players }: SharedWorld,
  ): Promise<{ readonly ok: true } | Refused | { readonly ok: false; readonly error: 'taken' }> {
    if (players.length < 2 || players.length > worldPlayersMax(map)) {
      return { ok: false, error: 'bad-world' }
    }
    const hashes = await Promise.all(players.map(({ token }) => this.host.hash(token)))
    if (this.host.load() !== null) return { ok: false, error: 'taken' }
    if (new Set(hashes).size !== hashes.length) return { ok: false, error: 'bad-world' }
    const made = createWorld(this.mapOf(map), {
      field,
      mapId: map,
      players: players.map(({ name, shape, country }, index) => ({
        id: playerId(index),
        name,
        shape,
        country,
      })),
      now: this.host.now(),
      easier,
    })
    if (!made.ok) return { ok: false, error: 'bad-world' }
    this.keep({
      id,
      map,
      world: made.world,
      tokens: Object.fromEntries(hashes.map((hash, index) => [playerId(index), hash])),
      attacks: [],
    })
    return { ok: true }
  }

  /** The world for anyone with its id, and with a token of one of its players, which one that is. */
  async view(
    token: string | null,
  ): Promise<{ readonly ok: true; readonly world: WorldView } | Refused> {
    const hash = token === null ? null : await this.host.hash(token)
    const data = this.host.load()
    if (data === null) return { ok: false, error: 'no-world' }
    return { ok: true, world: viewOf(data, hash === null ? undefined : playerOf(data, hash)?.id) }
  }

  /**
   * Begins an attack on a country, as the rules allow it. Against a bot country it answers the
   * attack, to be played in the browser; an attack of this player that was never handed in is
   * dropped and changes nothing. On a country of a player who is there it sends that player a
   * challenge and answers it. A player who is in a battle with another player can't attack (`busy`).
   * `helper` is one of their squires, or `null` for alone, and the defender's helper comes with the
   * rules; without it (`undefined`) the attack is an app's from before squires, and nobody helps.
   */
  async attack(
    token: string,
    country: CountryCode,
    helper?: CountryCode | null,
  ): Promise<{ readonly ok: true; readonly answer: AttackAnswer } | Refused> {
    const hash = await this.host.hash(token)
    const data = this.host.load()
    if (data === null) return { ok: false, error: 'no-world' }
    const player = playerOf(data, hash)
    if (player === undefined) return { ok: false, error: 'not-player' }
    // A challenge or a battle in a room is never dropped for a new attack, as a bot battle is.
    const withPlayer = [...(data.challenges ?? []), ...(data.duels ?? [])]
    if (withPlayer.some(({ attacker }) => attacker === player.id)) {
      return { ok: false, error: 'busy' }
    }

    const now = this.host.now()
    const map = this.mapOf(data.map)
    const begun = startBattle(
      data.world,
      map,
      player.id,
      country,
      this.present(),
      now,
      helper ?? null,
    )
    if (!begun.ok) return begun
    const { defender } = begun
    // An app from before squires cannot play a team battle: it never meets one, on either side.
    const alone = helper === undefined
    const world = alone ? withoutHelpers(begun.world, player.id) : begun.world
    const helpers = alone
      ? undefined
      : helperBots(playedMap(data.world, map), defender, begun.helpers)
    const attacks = data.attacks.filter(({ attacker }) => attacker !== player.id)

    if (defender.kind === 'player') {
      const challenge: Challenge = {
        id: this.host.newId(),
        country,
        attacker: player.id,
        defender: defender.id,
        until: now + ANSWER_MS,
      }
      this.commit({
        ...data,
        world,
        attacks,
        challenges: [...(data.challenges ?? []), challenge],
      })
      return { ok: true, answer: { challenge } }
    }

    const attack: Attack = {
      id: this.host.newId(),
      country,
      defender: { country: defender.country, level: defender.level, character: defender.character },
      shapes: [player.shape, botShapeFor(defender.country, player.shape, this.shapes)],
      ...(helpers === undefined ? {} : { helpers }),
    }
    this.commit({
      ...data,
      world,
      attacks: [...attacks, { ...attack, attacker: player.id }],
    })
    return { ok: true, answer: attack }
  }

  /**
   * A player names a country of theirs a squire of their own country, as the rules allow it, and
   * every socket is sent the world with its new name. Answers the world as it is now.
   */
  async nameSquire(
    token: string,
    country: CountryCode,
  ): Promise<{ readonly ok: true; readonly world: WorldView } | Refused> {
    const hash = await this.host.hash(token)
    const data = this.host.load()
    if (data === null) return { ok: false, error: 'no-world' }
    const player = playerOf(data, hash)
    if (player === undefined) return { ok: false, error: 'not-player' }
    const named = nameSquire(data.world, player.id, country)
    if (!named.ok) return named
    const next = this.commit({ ...data, world: named.world })
    return { ok: true, world: viewOf(next, player.id) }
  }

  /**
   * Takes in the moves of an attack's battle against a bot: replays them on the world's field, with
   * the attacker first, and accepts only a finished game of legal moves. Then the rules apply the
   * result, as if the defender had played when the bot stood in for a player, and the game gets an
   * id and goes to the archive with the world's id next to it.
   */
  async handIn(
    token: string,
    attackId: string,
    moves: readonly Move[],
  ): Promise<{ readonly ok: true; readonly answer: BattleAnswer } | Refused> {
    const hash = await this.host.hash(token)
    const data = this.host.load()
    if (data === null) return { ok: false, error: 'no-world' }
    const player = playerOf(data, hash)
    if (player === undefined) return { ok: false, error: 'not-player' }
    const attack = data.attacks.find(
      ({ id, attacker }) => id === attackId && attacker === player.id,
    )
    const fight = data.world.fights.find(
      ({ attacker, country }) => attacker === player.id && country === attack?.country,
    )
    if (attack === undefined || fight === undefined) return { ok: false, error: 'no-battle' }

    // The helpers are the ones the attack began with, whatever the squires are now.
    const helped = [
      ...(attack.helpers?.attacker == null ? [] : [attack.shapes[0]]),
      ...(attack.helpers?.defender == null ? [] : [attack.shapes[1]]),
    ]
    const config: GameConfig = {
      ...data.world.field,
      players: [...attack.shapes],
      ...(helped.length === 0 ? {} : { helpers: helped }),
    }
    const played = finishedGame(config, moves)
    if (played === null) return { ok: false, error: 'bad-game' }
    const { status } = played
    const result: BattleResult =
      status.kind !== 'won' ? 'draw' : status.winner === attack.shapes[0] ? 'attacker' : 'defender'

    const now = this.host.now()
    const gameId = this.host.newId()
    const finished = finishBattle(data.world, {
      country: attack.country,
      attacker: player.id,
      result,
      gameId,
      now,
    })
    if (!finished.ok) return { ok: false, error: 'no-battle' }
    const next = this.commit({
      ...data,
      world: finished.world,
      attacks: data.attacks.filter((each) => each !== attack),
    })

    const [attacker, bot] = attack.shapes
    const storedHelper = (helper: Helper | null | undefined) =>
      helper === undefined || helper === null
        ? {}
        : {
            helper: {
              country: helper.country,
              ai: { level: helper.level, character: helper.character },
            },
          }
    const players: StoredPlayer[] = [
      {
        id: attacker,
        ...(player.name === '' ? {} : { name: player.name }),
        ...storedHelper(attack.helpers?.attacker),
      },
      {
        id: bot,
        ai: { level: attack.defender.level, character: attack.defender.character },
        country: attack.defender.country,
        ...storedHelper(attack.helpers?.defender),
      },
    ]
    await this.host.archive(gameId, {
      config: {
        ...config,
        players: [...config.players],
        ...(config.helpers === undefined ? {} : { helpers: [...config.helpers] }),
      },
      moves: [...played.moves],
      startedAt: fight.since,
      players,
      result: status.kind === 'won' ? { kind: 'won', winner: status.winner } : { kind: 'draw' },
      owners: [{ token: hash, player: attacker }],
    })
    return { ok: true, answer: { world: viewOf(next, player.id), gameId } }
  }

  /**
   * A socket says something: `join` with a token makes a player there (anybody else only looks),
   * and `defend` answers a challenge to the player of the socket. The sender alone hears an error.
   */
  async message(socketId: string, raw: unknown): Promise<void> {
    const message = parseWorldClientMessage(raw)
    if (message === null) {
      this.error(socketId, 'invalid-message')
      return
    }
    if (this.host.load() === null) {
      this.host.close(socketId, CLOSE_UNKNOWN_WORLD, 'no-world')
      return
    }

    if (message.type === 'join') {
      const hash = await this.host.hash(message.token)
      const data = this.host.load()
      if (data === null) return
      const player = playerOf(data, hash)?.id ?? null
      this.host.attach(socketId, player)
      this.commit(data)
      return
    }

    const socket = this.host.sockets().find(({ id }) => id === socketId)
    if (socket?.joined !== true) {
      this.error(socketId, 'not-joined')
      return
    }
    if (socket.player === null) {
      this.error(socketId, 'not-player')
      return
    }
    await this.defend(socketId, socket.player, message.challenge)
  }

  /**
   * A socket went away. A player without an open socket isn't there any more: their countries are
   * locked, and a challenge to them becomes a battle against a bot, as when nobody answers.
   */
  closed(): void {
    const data = this.host.load()
    if (data === null) return
    const present = this.present()
    let next = data
    for (const challenge of data.challenges ?? []) {
      if (challenge.answered !== true && !present.has(challenge.defender)) {
        next = this.standIn(next, challenge)
      }
    }
    this.commit(next)
  }

  /**
   * The world's alarm went off: a challenge nobody answered within the minute becomes a battle
   * against a bot, as does one answered whose room never came. Nothing keeps two players busy for
   * ever: a battle against a bot standing in for a player lapses once its attacker has been away for
   * ten minutes, and a battle in a room the room never reported on lapses after `DUEL_MS`; both change
   * nothing.
   */
  wake(): void {
    const data = this.host.load()
    if (data === null) return
    const now = this.host.now()
    const present = this.present()
    let next = data
    for (const challenge of data.challenges ?? []) {
      const ends = challenge.until + (challenge.answered === true ? MAKING_ROOM_MS : 0)
      if (ends <= now) next = this.standIn(next, challenge)
    }
    const lapsed = [
      ...next.attacks.filter(
        (attack) =>
          standsIn(next, attack) &&
          !present.has(attack.attacker) &&
          (next.away?.[attack.attacker] ?? now) + STAND_IN_AWAY_MS <= now,
      ),
      ...(next.duels ?? []).filter((duel) => duel.since + DUEL_MS <= now),
    ]
    if (lapsed.length > 0) {
      // Without its fight, commit drops the attack or the duel as well.
      next = {
        ...next,
        world: {
          ...next.world,
          fights: next.world.fights.filter(
            (fight) =>
              !lapsed.some(
                ({ attacker, country }) => attacker === fight.attacker && country === fight.country,
              ),
          ),
        },
      }
    }
    this.commit(next)
  }

  /**
   * A room this world made says how its battle ended: the winner's shape, or null for a draw, and
   * the id its game is kept under (none when somebody lost by being away). The rules apply it: only
   * the attacker can lose a life, and the defender who loses gives up only the country.
   */
  report(room: string, report: RoomReport): void {
    if (report.kind !== 'over') return
    const data = this.host.load()
    const duel = data?.duels?.find((each) => each.room === room)
    if (data === null || duel === undefined) return
    const shapeOf = (id: string) => data.world.players.find((player) => player.id === id)?.shape
    const result: BattleResult =
      report.winner === null
        ? 'draw'
        : report.winner === shapeOf(duel.attacker)
          ? 'attacker'
          : report.winner === shapeOf(duel.defender)
            ? 'defender'
            : 'draw'
    const finished = finishBattle(data.world, {
      country: duel.country,
      attacker: duel.attacker,
      result,
      gameId: report.gameId ?? null,
      now: this.host.now(),
    })
    this.commit({
      ...data,
      world: finished.ok ? finished.world : data.world,
      duels: (data.duels ?? []).filter((each) => each !== duel),
    })
  }

  /**
   * The defender answers a challenge within its minute: the world makes a room for the two, the
   * attacker first, and sends both its code. A room that can't be made turns the challenge into a
   * battle against a bot, as when nobody answers.
   */
  private async defend(socketId: string, player: string, id: string): Promise<void> {
    const data = this.host.load()
    if (data === null) return
    const challenge = data.challenges?.find(
      (each) =>
        each.id === id &&
        each.defender === player &&
        each.answered !== true &&
        each.until >= this.host.now(),
    )
    if (challenge === undefined) {
      this.error(socketId, 'no-challenge')
      return
    }
    // Answered before the room is asked for, so that the minute or going away can't end it meanwhile.
    this.commit({
      ...data,
      challenges: (data.challenges ?? []).map((each) =>
        each === challenge ? { ...each, answered: true as const } : each,
      ),
    })

    const seat = (playerId: string): HouseSeat | null => {
      const one = data.world.players.find(({ id: each }) => each === playerId)
      const token = data.tokens[playerId]
      return one === undefined || token === undefined
        ? null
        : { token, name: one.name, shape: one.shape }
    }
    const seats = [seat(challenge.attacker), seat(challenge.defender)]
    const room = seats.every((each) => each !== null)
      ? await this.host.makeRoom(data.world.field, seats)
      : null

    const after = this.host.load()
    const answered = after?.challenges?.find((each) => each.id === challenge.id)
    // The world may have ended meanwhile, which ends every battle going on.
    if (after === null || answered === undefined) return
    if (room === null) {
      this.commit(this.standIn(after, answered))
      return
    }
    this.commit({
      ...after,
      challenges: (after.challenges ?? []).filter((each) => each !== answered),
      duels: [
        ...(after.duels ?? []),
        {
          id: challenge.id,
          country: challenge.country,
          attacker: challenge.attacker,
          defender: challenge.defender,
          room,
          since: this.host.now(),
        },
      ],
    })
  }

  /**
   * A challenge becomes a battle against a bot at the country's own level and character, played in
   * the attacker's browser and handed in as any attack. The battle goes on (`fights`), so the
   * defender stays busy until it is handed in; its result counts as if they had played.
   */
  private standIn(data: WorldData, challenge: WaitingChallenge): WorldData {
    const country = this.mapOf(data.map).find(({ code }) => code === challenge.country)
    const attacker = data.world.players.find(({ id }) => id === challenge.attacker)
    const challenges = (data.challenges ?? []).filter((each) => each !== challenge)
    if (country === undefined || attacker === undefined) return { ...data, challenges }
    const attack: OpenAttack = {
      id: challenge.id,
      country: country.code,
      defender: {
        country: country.code,
        level: playedLevel(data.world, country),
        character: country.character,
      },
      shapes: [attacker.shape, botShapeFor(country.code, attacker.shape, this.shapes)],
      attacker: attacker.id,
    }
    return {
      ...data,
      challenges,
      attacks: [...data.attacks.filter((each) => each.attacker !== attacker.id), attack],
    }
  }

  /** The ids of the players who are there: with at least one open socket that joined. */
  private present(): Set<string> {
    const present = new Set<string>()
    for (const { open, joined, player } of this.host.sockets()) {
      if (open && joined && player !== null) present.add(player)
    }
    return present
  }

  /**
   * Saves the world after a change, with only the attacks, challenges and duels of battles that are
   * still going on, and who is away since when; asks for the next wake and tells every socket.
   */
  private commit(changed: WorldData): WorldData {
    const now = this.host.now()
    const present = this.present()
    const { fights } = changed.world
    const going = (each: { readonly attacker: string; readonly country: CountryCode }) =>
      fights.some(({ attacker, country }) => attacker === each.attacker && country === each.country)
    const away: Record<string, number> = {}
    for (const { id } of changed.world.players) {
      if (!present.has(id)) away[id] = changed.away?.[id] ?? now
    }
    const data: WorldData = {
      ...changed,
      attacks: changed.attacks.filter(going),
      challenges: (changed.challenges ?? []).filter(going),
      duels: (changed.duels ?? []).filter(going),
      away,
    }
    this.keep(data)
    this.host.wakeAt(nextWake(data, present))
    this.broadcast(data, present)
    return data
  }

  /**
   * Stores the world, and hands its summary to the archive when it is new or differs from the one
   * of the world as it was: who is there and a battle that begins change nothing a card shows.
   */
  private keep(data: WorldData): void {
    const before = this.host.load()
    this.host.save(data)
    const summary = summaryOf(data)
    if (before !== null && JSON.stringify(summaryOf(before)) === JSON.stringify(summary)) return
    this.host.summarise(
      summary,
      Object.entries(data.tokens).map(([player, token]) => ({ token, player })),
    )
  }

  private broadcast(data: WorldData, present: ReadonlySet<string>): void {
    for (const socket of this.host.sockets()) {
      if (socket.open && socket.joined)
        this.host.send(socket.id, stateFor(data, socket.player, present))
    }
  }

  private error(socketId: string, error: WorldErrorCode): void {
    this.host.send(socketId, { type: 'error', error })
  }
}

/** The id of the player at this place: `1`, `2`, … */
function playerId(index: number): string {
  return String(index + 1)
}

/** Whether this attack is a battle against a bot that stands in for a player who didn't answer. */
function standsIn(data: WorldData, attack: OpenAttack): boolean {
  return data.world.fights.some(
    ({ attacker, country, defender }) =>
      attacker === attack.attacker && country === attack.country && defender.kind === 'player',
  )
}

/**
 * When the world has to wake next: when the first challenge's minute is up (or, answered, its time
 * to get a room), when the first attacker who is away of a battle that stands in for a player has
 * been away for ten minutes, or when the first battle in a room lapses.
 */
export function nextWake(data: WorldData, present: ReadonlySet<string>): number | null {
  const times = [
    ...(data.challenges ?? []).map(
      (challenge) => challenge.until + (challenge.answered === true ? MAKING_ROOM_MS : 0),
    ),
    ...(data.duels ?? []).map((duel) => duel.since + DUEL_MS),
    ...data.attacks.flatMap((attack) => {
      const since = data.away?.[attack.attacker]
      return standsIn(data, attack) && !present.has(attack.attacker) && since !== undefined
        ? [since + STAND_IN_AWAY_MS]
        : []
    }),
  ]
  return times.length === 0 ? null : Math.min(...times)
}

/** The world as one socket sees it: the world, who is there, the challenges, and the player's own battle. */
function stateFor(
  data: WorldData,
  player: string | null,
  present: ReadonlySet<string>,
): WorldStateMessage {
  const attack = player === null ? undefined : data.attacks.find((each) => each.attacker === player)
  const duel =
    player === null
      ? undefined
      : data.duels?.find((each) => each.attacker === player || each.defender === player)
  return {
    type: 'state',
    world: viewOf(data, player ?? undefined),
    there: data.world.players.flatMap(({ id }) => (present.has(id) ? [id] : [])),
    challenges: (data.challenges ?? []).flatMap((challenge) =>
      challenge.answered === true
        ? []
        : [
            {
              id: challenge.id,
              country: challenge.country,
              attacker: challenge.attacker,
              defender: challenge.defender,
              until: challenge.until,
            },
          ],
    ),
    ...(attack === undefined ? {} : { attack: attackOf(attack) }),
    ...(duel === undefined ? {} : { room: duel.room }),
  }
}

/**
 * An open attack as `POST .../attacks` answered it: all but who began it. Never copied field by
 * field, so a field `Attack` gets later is sent too: the page plays the battle from this (#250).
 */
function attackOf({ attacker: _attacker, ...attack }: OpenAttack): Attack {
  return attack
}

/**
 * The game these moves play on a new field of this config, when every move is legal and the last
 * one ends it; null otherwise. A move after the end is refused, as the engine refuses it.
 */
function finishedGame(config: GameConfig, moves: readonly Move[]): GameState | null {
  let state = createGame(config)
  for (const move of moves) {
    const result = applyMove(state, move)
    if (!result.ok) return null
    state = result.state
  }
  return state.status.kind === 'playing' ? null : state
}

/** The world with this attacker's fight as if nobody helped: what an app from before squires meets. */
function withoutHelpers(world: WorldState, attacker: string): WorldState {
  return {
    ...world,
    fights: world.fights.map((fight) =>
      fight.attacker === attacker
        ? { country: fight.country, attacker, defender: fight.defender, since: fight.since }
        : fight,
    ),
  }
}

/**
 * How the helpers of an attack play: per side none, or the squire's country with the level and
 * character `helperBot` gives it, the leader being the bot country that defends, or nobody for a
 * person; left out when nobody helps.
 */
function helperBots(
  map: WorldMap,
  defender: Defender,
  helpers: Helpers,
): { readonly attacker: Helper | null; readonly defender: Helper | null } | undefined {
  const asBot = (country: CountryCode | null, leader: CountryCode | null): Helper | null => {
    const bot = country === null ? null : helperBot(map, country, leader)
    return country === null || bot === null ? null : { country, ...bot }
  }
  const result = {
    attacker: asBot(helpers.attacker, null),
    defender: asBot(helpers.defender, defender.kind === 'bot' ? defender.country : null),
  }
  return result.attacker === null && result.defender === null ? undefined : result
}

function playerOf(data: WorldData, hash: string): WorldPlayer | undefined {
  return data.world.players.find(({ id }) => data.tokens[id] === hash)
}

function viewOf(data: WorldData, you: string | undefined): WorldView {
  const { world } = data
  return {
    id: data.id,
    map: data.map ?? DEFAULT_MAP,
    ...world,
    players: [...world.players],
    battles: [...world.battles],
    fights: [...world.fights],
    squires: [...(world.squires ?? [])],
    ...(you === undefined ? {} : { you }),
  }
}

/**
 * What a card of this world shows in Spellen: its map (Europe when it names none); per player the
 * name, shape, the country they began in, how many countries they hold and their lives; who holds
 * every country; the field; whether it is going, won or over; and when it began and ended. Never a
 * token.
 */
export function summaryOf({ id, map = DEFAULT_MAP, world }: WorldData): WorldSummary {
  const owners = Object.values(world.owners)
  return {
    id,
    map,
    field: { ...world.field },
    players: world.players.map((player) => ({
      ...player,
      countries: owners.filter((owner) => owner.kind === 'player' && owner.id === player.id).length,
    })),
    owners: { ...world.owners },
    status: world.endedAt === null ? 'going' : world.winner === null ? 'over' : 'won',
    startedAt: world.startedAt,
    endedAt: world.endedAt,
  }
}
