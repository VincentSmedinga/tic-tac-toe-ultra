import { applyMove, createGame } from '../shared/game/index.ts'
import type { GameConfig, GameState, Move } from '../shared/game/index.ts'
import type { StoredPlayer } from '../shared/protocol.ts'
import { SHAPE_IDS } from '../shared/shapes.ts'
import type { ShapeId } from '../shared/shapes.ts'
import { EUROPE } from '../shared/world/europe.ts'
import { createWorld, finishBattle, startBattle } from '../shared/world/rules.ts'
import type {
  BattleResult,
  CountryCode,
  World as WorldState,
  WorldMap,
  WorldPlayer,
} from '../shared/world/rules.ts'
import type {
  Attack,
  BattleAnswer,
  NewWorld,
  WorldErrorCode,
  WorldView,
} from '../shared/world-protocol.ts'
import type { Finished } from './room-logic.ts'

/** An attack that was begun and not handed in yet, with who began it. */
export interface OpenAttack extends Attack {
  readonly attacker: string
}

/** What a world keeps: its id, the state of the rules, the hashed token of each player and the attacks going on. */
export interface WorldData {
  readonly id: string
  readonly world: WorldState
  /** The SHA-256 of each player's token, by player id: a token itself is never kept. */
  readonly tokens: Readonly<Record<string, string>>
  /** At most one per attacker, and only for a battle that is going on (`world.fights`). */
  readonly attacks: readonly OpenAttack[]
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
}

interface Refused {
  readonly ok: false
  readonly error: WorldErrorCode
}

/** The id of the one player of a world played alone. */
const SOLO_PLAYER = '1'

/**
 * What a world does when somebody asks it something: make it, show it, begin an attack and take a
 * battle in. The rules are in `shared/world/rules.ts`; this applies them to what is kept, checks a
 * battle with the engine and hands it to the archive. A world is never deleted.
 */
export class WorldSession {
  private readonly host: WorldHost
  private readonly map: WorldMap

  constructor(host: WorldHost, map: WorldMap = EUROPE) {
    this.host = host
    this.map = map
  }

  /**
   * Makes a world for one player, who begins in `country` with `shape`. `taken` when this id
   * already has a world (the Worker then tries another), `bad-world` when the rules refuse it.
   */
  async create(
    id: string,
    token: string,
    { field, country, shape }: NewWorld,
  ): Promise<{ readonly ok: true } | Refused | { readonly ok: false; readonly error: 'taken' }> {
    const hash = await this.host.hash(token)
    if (this.host.load() !== null) return { ok: false, error: 'taken' }
    const made = createWorld(this.map, {
      field,
      players: [{ id: SOLO_PLAYER, shape, name: '', country }],
      now: this.host.now(),
    })
    if (!made.ok) return { ok: false, error: 'bad-world' }
    this.host.save({ id, world: made.world, tokens: { [SOLO_PLAYER]: hash }, attacks: [] })
    return { ok: true }
  }

  /** The world for anyone with its id, and with a token of one of its players, which one that is. */
  async view(
    token: string | null,
  ): Promise<{ readonly ok: true; readonly world: WorldView } | Refused> {
    const hash = token === null ? null : await this.host.hash(token)
    const data = this.host.load()
    if (data === null) return { ok: false, error: 'no-world' }
    return { ok: true, world: viewOf(data, hash) }
  }

  /**
   * Begins an attack on a country, as the rules allow it, against the bot country that holds it;
   * an attack of this player that was never handed in is dropped and changes nothing.
   */
  async attack(
    token: string,
    country: CountryCode,
  ): Promise<{ readonly ok: true; readonly attack: Attack } | Refused> {
    const hash = await this.host.hash(token)
    const data = this.host.load()
    if (data === null) return { ok: false, error: 'no-world' }
    const player = playerOf(data, hash)
    if (player === undefined) return { ok: false, error: 'not-player' }

    // Alone in a world, the player is the only one there: until worlds are shared (#158) nobody
    // else's country can be attacked.
    const present = new Set([player.id])
    const begun = startBattle(data.world, this.map, player.id, country, present, this.host.now())
    if (!begun.ok) return begun
    const { defender } = begun
    if (defender.kind !== 'bot') return { ok: false, error: 'locked' }

    const attack: Attack = {
      id: this.host.newId(),
      country,
      defender: { country: defender.country, level: defender.level, character: defender.character },
      shapes: [player.shape, botShape(player.shape)],
    }
    this.host.save({
      ...data,
      world: begun.world,
      attacks: [
        ...data.attacks.filter(({ attacker }) => attacker !== player.id),
        { ...attack, attacker: player.id },
      ],
    })
    return { ok: true, attack }
  }

  /**
   * Takes in the moves of an attack's battle: replays them on the world's field, with the attacker
   * first, and accepts only a finished game of legal moves. Then the rules apply the result, and the
   * game gets an id and goes to the archive with the world's id next to it.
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

    const config: GameConfig = { ...data.world.field, players: [...attack.shapes] }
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
    const world = finished.world
    const next: WorldData = {
      ...data,
      world,
      // The world's end ends every battle going on, and their attacks with them.
      attacks: data.attacks.filter(
        (each) =>
          each !== attack &&
          world.fights.some(
            ({ attacker, country }) => attacker === each.attacker && country === each.country,
          ),
      ),
    }
    this.host.save(next)

    const [attacker, bot] = attack.shapes
    const players: StoredPlayer[] = [
      { id: attacker, ...(player.name === '' ? {} : { name: player.name }) },
      {
        id: bot,
        ai: { level: attack.defender.level, character: attack.defender.character },
        country: attack.defender.country,
      },
    ]
    await this.host.archive(gameId, {
      config: { ...config, players: [...config.players] },
      moves: [...played.moves],
      startedAt: fight.since,
      players,
      result: status.kind === 'won' ? { kind: 'won', winner: status.winner } : { kind: 'draw' },
      owners: [{ token: hash, player: attacker }],
    })
    return { ok: true, answer: { world: viewOf(next, hash), gameId } }
  }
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

/** The shape a bot country plays with: the first one, in the order of the shapes, that the attacker doesn't have. */
export function botShape(attacker: ShapeId): ShapeId {
  const shape = SHAPE_IDS.find((id) => id !== attacker)
  if (shape === undefined) throw new Error('unreachable: there are thirty-six shapes')
  return shape
}

function playerOf(data: WorldData, hash: string): WorldPlayer | undefined {
  return data.world.players.find(({ id }) => data.tokens[id] === hash)
}

function viewOf(data: WorldData, hash: string | null): WorldView {
  const you = hash === null ? undefined : playerOf(data, hash)?.id
  const { world } = data
  return {
    id: data.id,
    ...world,
    players: [...world.players],
    battles: [...world.battles],
    fights: [...world.fights],
    ...(you === undefined ? {} : { you }),
  }
}
