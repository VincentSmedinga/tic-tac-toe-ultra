/**
 * The rules of a world: conquer a map country by country, one battle at a time, against bot
 * countries and each other (docs/plan.md, World). Pure and immutable like the engine, with no
 * browser or Node APIs, so the `World` Durable Object and the app use the same rules. The map is an
 * argument, so the rules work on any map; `docs/architecture/world.md` describes them.
 */
import { cellCount } from '../game/index.ts'
import type { BotCharacter, BotLevel } from '../game/index.ts'
import { isValidField } from '../room.ts'
import type { FieldSettings } from '../room.ts'
import type { ShapeId } from '../shapes.ts'
import type { MapId } from './maps.ts'
import { dayNumber } from '../stats.ts'

/** A country, by its ISO 3166 alpha-3 code (`KOS` for Kosovo). */
export type CountryCode = string

/** A country of the map, as the rules need it. */
export interface WorldCountry {
  readonly code: CountryCode
  /** How well its bot plays, from the country's land area. */
  readonly level: BotLevel
  /** How its bot plays, from the family's table (`characters.ts`). */
  readonly character: BotCharacter
  /** The neighbours over land. */
  readonly land: readonly CountryCode[]
  /** The neighbours over sea that aren't neighbours over land as well. */
  readonly sea: readonly CountryCode[]
}

/** The countries of a world and their borders. */
export type WorldMap = readonly WorldCountry[]

/** The lives of a player when a world begins. */
export const START_LIVES = 3

/** The fewest players a world takes: one alone, two together. */
export const WORLD_PLAYERS = { min: 1 } as const

/**
 * The most players a world takes together, by its map: Eurasia has room for sixteen starts that
 * don't touch (#281, docs/plan.md), Europe and Asia for eight. A map from before maps named is Europe.
 */
export function worldPlayersMax(map: MapId | undefined): number {
  return map === 'eurasia' ? 16 : 8
}

/** The most players any world takes: what a schema allows before the map is known. */
export const WORLD_PLAYERS_LIMIT = 16

/** A world's field has more cells than this: on smaller ones the bot can't be beaten. */
export const SMALLEST_CELLS = 36

/** The field of a world when nobody chooses another: 7 × 7, five in a row. */
export const DEFAULT_WORLD_FIELD: FieldSettings = { width: 7, height: 7, winLength: 5 }

export interface WorldPlayer {
  readonly id: string
  readonly shape: ShapeId
  /** Empty in a world played alone. */
  readonly name: string
  /** The country the player began in. */
  readonly country: CountryCode
  /** A player without lives is out (`isIn`). */
  readonly lives: number
}

/** Who holds a country: a player, or a bot country (at the start every country is its own). */
export type Owner =
  | { readonly kind: 'player'; readonly id: string }
  | { readonly kind: 'bot'; readonly country: CountryCode }

/** Who defends a country in a battle: its owner, and for a bot country how its bot plays. */
export type Defender =
  | { readonly kind: 'player'; readonly id: string }
  | {
      readonly kind: 'bot'
      readonly country: CountryCode
      readonly level: BotLevel
      readonly character: BotCharacter
    }

/** Who won a battle: the attacker, the defender, or nobody. */
export type BattleResult = 'attacker' | 'defender' | 'draw'

/**
 * The squires that help in a battle, one per side, by their country code: the attacker's, and the
 * defender's (a bot country's squire, or the attacked country itself when it is a squire).
 */
export interface Helpers {
  readonly attacker: CountryCode | null
  readonly defender: CountryCode | null
}

/** How a squire plays: its own country's level, and a character (see `helperBot`). */
export interface HelperBot {
  readonly level: BotLevel
  readonly character: BotCharacter
}

/** A battle that has been played. */
export interface Battle {
  readonly country: CountryCode
  readonly attacker: string
  readonly defender: Owner
  readonly result: BattleResult
  /**
   * The id of the stored game; null for a battle between players that somebody lost by being away
   * for a minute, which keeps no game (a game that isn't finished is never kept).
   */
  readonly gameId: string | null
  /** When it ended, in milliseconds since 1970. */
  readonly at: number
  /** Who helped, when somebody did; a battle from before squires, or without helpers, has none. */
  readonly helpers?: Helpers
}

/** A battle that is going on. */
export interface Fight {
  readonly country: CountryCode
  readonly attacker: string
  readonly defender: Owner
  /** When it began, in milliseconds since 1970. */
  readonly since: number
  /** Who helps, when somebody does: kept, so the battle means the same if the world changes. */
  readonly helpers?: Helpers
}

export interface World {
  readonly field: FieldSettings
  readonly players: readonly WorldPlayer[]
  /** The owner of every country of the map, by its code. */
  readonly owners: Readonly<Record<CountryCode, Owner>>
  /** The battles played, oldest first. */
  readonly battles: readonly Battle[]
  /** The battles going on: at most one per country and one per attacker. */
  readonly fights: readonly Fight[]
  readonly startedAt: number
  /** When it was won or over; null while it goes on. */
  readonly endedAt: number | null
  /** The player who owns every country, once somebody does. */
  readonly winner: string | null
  /**
   * The countries players have named a squire of their own country (`nameSquire`); a world stored
   * before squires has none. The country's owner is the player who named it: a name is dropped
   * when the country changes hands (`finishBattle`).
   */
  readonly squires?: readonly CountryCode[]
  /**
   * Chosen when the world is made: the countries that are hard on the map play as medium (see
   * `playedLevel`). A world stored before it, or made without it, plays every level as it is.
   */
  readonly easier?: true
}

export interface NewPlayer {
  readonly id: string
  readonly shape: ShapeId
  readonly name: string
  readonly country: CountryCode
}

/**
 * Why a world can't begin: a field too small or not one the engine plays (`field`), too few or too
 * many players or two with one id or shape (`players`), or a country that isn't on the map or that
 * two players chose (`country`).
 */
export type WorldError = 'field' | 'players' | 'country'

/**
 * Why a player can't attack a country: the world is won or over, the player is out (without lives
 * or countries, or not in this world), they own it already, it borders none of theirs, a battle is
 * going on for it or with whoever owns it or with the attacker as defender (`busy`), its owner
 * isn't there (`locked`), or the helper they ask for isn't one of their squires, or they ask for
 * one against a player's country (`helper`).
 */
export type AttackError =
  'world-over' | 'out' | 'own' | 'not-neighbour' | 'busy' | 'locked' | 'helper'

/**
 * Why a player can't name a country a squire: the world is won or over, the player is out, the
 * country isn't theirs, it is the country they began in, or it is a squire already.
 */
export type NameError = 'world-over' | 'out' | 'not-yours' | 'start' | 'already'

/**
 * Whether a player is in: they have lives left and own a country. A player who is out can look,
 * but not attack: without lives, or without a country, which a player loses while defending.
 */
export function isIn(world: Pick<World, 'owners'>, player: WorldPlayer): boolean {
  return (
    player.lives > 0 &&
    Object.values(world.owners).some((owner) => owner.kind === 'player' && owner.id === player.id)
  )
}

/** Whether a field is one a world is played on: one the engine plays, with more than 36 cells. */
export function isWorldField(field: FieldSettings): boolean {
  return isValidField(field) && cellCount(field) > SMALLEST_CELLS
}

/**
 * A new world: every country its own bot, except the countries the players begin in, and every
 * player with three lives.
 */
export function createWorld(
  map: WorldMap,
  {
    field = DEFAULT_WORLD_FIELD,
    mapId,
    players,
    now,
    easier,
  }: {
    readonly field?: FieldSettings
    /** The id of the map, which sets how many players the world takes; Europe without one. */
    readonly mapId?: MapId
    readonly players: readonly NewPlayer[]
    readonly now: number
    readonly easier?: boolean
  },
):
  | { readonly ok: true; readonly world: World }
  | { readonly ok: false; readonly error: WorldError } {
  if (!isWorldField(field)) return { ok: false, error: 'field' }
  const distinct = (values: readonly string[]) => new Set(values).size === values.length
  if (
    players.length < WORLD_PLAYERS.min ||
    players.length > worldPlayersMax(mapId) ||
    !distinct(players.map(({ id }) => id)) ||
    !distinct(players.map(({ shape }) => shape))
  ) {
    return { ok: false, error: 'players' }
  }
  const countries = players.map(({ country }) => country)
  if (!distinct(countries) || !countries.every((code) => countryOf(map, code))) {
    return { ok: false, error: 'country' }
  }
  if (countries.some((code) => nearbyStart(map, code, countries) !== null)) {
    return { ok: false, error: 'country' }
  }

  const owners: Record<CountryCode, Owner> = {}
  for (const { code } of map) owners[code] = { kind: 'bot', country: code }
  for (const { id, country } of players) owners[country] = { kind: 'player', id }

  return {
    ok: true,
    world: {
      field,
      players: players.map((player) => ({ ...player, lives: START_LIVES })),
      owners,
      battles: [],
      fights: [],
      startedAt: now,
      endedAt: null,
      winner: null,
      ...(easier === true ? { easier: true as const } : {}),
    },
  }
}

/**
 * The level a country plays at in this world: its own, except that in an easier world a hard
 * country plays as medium. Every place that needs a country's level asks here (or uses
 * `playedMap`), so none can forget the choice.
 */
export function playedLevel(world: Pick<World, 'easier'>, country: WorldCountry): BotLevel {
  return world.easier === true && country.level === 'hard' ? 'medium' : country.level
}

/** The map with every country at the level it plays in this world (the same map when it is not easier). */
export function playedMap(world: Pick<World, 'easier'>, map: WorldMap): WorldMap {
  if (world.easier !== true) return map
  return map.map((country) => ({ ...country, level: playedLevel(world, country) }))
}

/**
 * The country that stops a player from beginning in `country`, in a world of several players: one
 * of `others`, the countries the other players begin in, that borders it over land or over sea
 * (issue #258). Null when none does, and for a country another player holds: that one is refused
 * for being taken, not for being near. Only when countries are chosen and a world is made; a
 * world that exists is never looked at again.
 */
export function nearbyStart(
  map: WorldMap,
  country: CountryCode,
  others: readonly CountryCode[],
): CountryCode | null {
  return others.find((other) => other !== country && areNeighbours(map, country, other)) ?? null
}

/** Whether two countries share a border, over land or over sea. */
export function areNeighbours(map: WorldMap, a: CountryCode, b: CountryCode): boolean {
  const country = countryOf(map, a)
  return country !== undefined && (country.land.includes(b) || country.sea.includes(b))
}

/**
 * Who defends a country: the player who owns it, or the bot country that holds it, playing with
 * the level and character of that bot country, so a country France has taken plays as France.
 */
export function defenderOf(world: World, map: WorldMap, country: CountryCode): Defender | null {
  const owner = world.owners[country]
  if (owner === undefined) return null
  if (owner.kind === 'player') return owner
  const bot = countryOf(map, owner.country)
  if (bot === undefined) return null
  return {
    kind: 'bot',
    country: bot.code,
    level: playedLevel(world, bot),
    character: bot.character,
  }
}

/**
 * Whether a player may attack a country now, and who would defend it. `present` are the ids of the
 * players who are there: the countries of a player who isn't are locked (only the server knows who
 * is there). A battle the attacker began earlier and never finished doesn't count: a new attack
 * takes its place.
 */
export function checkAttack(
  world: World,
  map: WorldMap,
  attacker: string,
  country: CountryCode,
  present: ReadonlySet<string>,
  helper: CountryCode | null = null,
):
  | { readonly ok: true; readonly defender: Defender }
  | { readonly ok: false; readonly error: AttackError } {
  if (world.endedAt !== null) return { ok: false, error: 'world-over' }
  const player = world.players.find(({ id }) => id === attacker)
  if (player === undefined || !isIn(world, player)) return { ok: false, error: 'out' }
  const owner = world.owners[country]
  if (owner?.kind === 'player' && owner.id === attacker) return { ok: false, error: 'own' }
  const borders = Object.entries(world.owners).some(
    ([code, held]) =>
      held.kind === 'player' && held.id === attacker && areNeighbours(map, code, country),
  )
  const defender = defenderOf(world, map, country)
  if (owner === undefined || defender === null || !borders) {
    return { ok: false, error: 'not-neighbour' }
  }

  const others = world.fights.filter((fight) => fight.attacker !== attacker)
  const fighting = (id: string) =>
    others.some(
      (fight) =>
        fight.attacker === id || (fight.defender.kind === 'player' && fight.defender.id === id),
    )
  if (
    others.some((fight) => fight.country === country) ||
    (owner.kind === 'player' && fighting(owner.id)) ||
    fighting(attacker)
  ) {
    return { ok: false, error: 'busy' }
  }
  if (owner.kind === 'player' && !present.has(owner.id)) return { ok: false, error: 'locked' }
  if (
    helper !== null &&
    (owner.kind === 'player' ||
      !squiresOf(world, { kind: 'player', id: attacker }).includes(helper))
  ) {
    return { ok: false, error: 'helper' }
  }
  return { ok: true, defender }
}

/**
 * Begins a battle for a country, when `checkAttack` allows it, with the attacker's helper (one of
 * their squires, or none). A battle the attacker began before and never finished is dropped: it
 * changes nothing. The helpers of both sides are kept in the battle when there are any.
 */
export function startBattle(
  world: World,
  map: WorldMap,
  attacker: string,
  country: CountryCode,
  present: ReadonlySet<string>,
  now: number,
  helper: CountryCode | null = null,
):
  | {
      readonly ok: true
      readonly world: World
      readonly defender: Defender
      readonly helpers: Helpers
    }
  | { readonly ok: false; readonly error: AttackError } {
  const checked = checkAttack(world, map, attacker, country, present, helper)
  if (!checked.ok) return checked
  const owner = world.owners[country]
  if (owner === undefined) return { ok: false, error: 'not-neighbour' }
  const helpers = helpersOf(world, map, country, helper)
  const helped = helpers.attacker !== null || helpers.defender !== null
  const fights = [
    ...world.fights.filter((fight) => fight.attacker !== attacker),
    { country, attacker, defender: owner, since: now, ...(helped ? { helpers } : {}) },
  ]
  return { ok: true, world: { ...world, fights }, defender: checked.defender, helpers }
}

/**
 * Ends the battle the attacker is fighting for a country, with its result and the id of the
 * stored game. The attacker who wins gets the country; the attacker who loses loses a life and no
 * country, and with the last one all their countries go to whoever defended and they are out. A
 * draw changes nothing, and a defender never loses a life, though a player who loses their last
 * country while defending is out. Whoever helped changes none of it, and the names of the squires
 * of every country that changed hands are dropped. Then the world is won when one player owns
 * every country, and over when every player is out.
 */
export function finishBattle(
  world: World,
  {
    country,
    attacker,
    result,
    gameId,
    now,
  }: {
    readonly country: CountryCode
    readonly attacker: string
    readonly result: BattleResult
    readonly gameId: string | null
    readonly now: number
  },
):
  | { readonly ok: true; readonly world: World }
  | { readonly ok: false; readonly error: 'no-battle' } {
  const fight = world.fights.find((each) => each.country === country && each.attacker === attacker)
  if (fight === undefined || world.endedAt !== null) return { ok: false, error: 'no-battle' }

  let owners = world.owners
  let players = world.players
  if (result === 'attacker') {
    owners = { ...owners, [country]: { kind: 'player', id: attacker } }
  } else if (result === 'defender') {
    players = players.map((player) =>
      player.id === attacker ? { ...player, lives: player.lives - 1 } : player,
    )
    if (players.some((player) => player.id === attacker && player.lives <= 0)) {
      owners = Object.fromEntries(
        Object.entries(owners).map(([code, owner]) => [
          code,
          owner.kind === 'player' && owner.id === attacker ? fight.defender : owner,
        ]),
      )
    }
  }

  const battle: Battle = {
    country,
    attacker,
    defender: fight.defender,
    result,
    gameId,
    at: now,
    ...(fight.helpers === undefined ? {} : { helpers: fight.helpers }),
  }
  const squires = keptSquires(world, owners)
  const winner = soleOwner(owners)
  const over = winner !== null || !players.some((player) => isIn({ owners }, player))
  return {
    ok: true,
    world: {
      ...world,
      players,
      owners,
      ...(squires === undefined ? {} : { squires }),
      battles: [...world.battles, battle],
      fights: over ? [] : world.fights.filter((each) => each !== fight),
      endedAt: over ? now : null,
      winner,
    },
  }
}

/**
 * Whose squire a country is: a player's, when that player named it and holds it (never the country
 * they began in), or a bot country's, when it holds a country that isn't its own. Otherwise nobody's.
 */
export function squireOf(
  world: Pick<World, 'owners' | 'players' | 'squires'>,
  country: CountryCode,
): Owner | null {
  const owner = world.owners[country]
  if (owner === undefined) return null
  if (owner.kind === 'bot') return owner.country === country ? null : owner
  const named = world.squires?.includes(country) === true
  const start = world.players.find(({ id }) => id === owner.id)?.country
  return named && start !== country ? owner : null
}

/** The squires of a leader, a player or a bot country, in the order of the world's owners. */
export function squiresOf(
  world: Pick<World, 'owners' | 'players' | 'squires'>,
  leader: Owner,
): CountryCode[] {
  return Object.keys(world.owners).filter((code) => {
    const of = squireOf(world, code)
    return (
      of !== null &&
      (of.kind === 'player'
        ? leader.kind === 'player' && leader.id === of.id
        : leader.kind === 'bot' && leader.country === of.country)
    )
  })
}

/**
 * The strongest of some squires: the highest level (hard, medium, easy), and on a tie the lower
 * country code, so the answer is the same every time. Null when there are none.
 */
export function strongestSquire(
  map: WorldMap,
  squires: readonly CountryCode[],
): CountryCode | null {
  const rank: Record<BotLevel, number> = { easy: 0, medium: 1, hard: 2 }
  let best: WorldCountry | undefined
  for (const code of squires) {
    const country = countryOf(map, code)
    if (country === undefined) continue
    const better =
      best === undefined ||
      rank[country.level] > rank[best.level] ||
      (rank[country.level] === rank[best.level] && country.code < best.code)
    if (better) best = country
  }
  return best?.code ?? null
}

/**
 * A player names a country of theirs a squire of their own country: any number, none to begin with.
 * Refused when the world is over, the player is out, the country isn't theirs, it is the country
 * they began in, or it is a squire already. There is no way back.
 */
export function nameSquire(
  world: World,
  player: string,
  country: CountryCode,
):
  { readonly ok: true; readonly world: World } | { readonly ok: false; readonly error: NameError } {
  if (world.endedAt !== null) return { ok: false, error: 'world-over' }
  const who = world.players.find(({ id }) => id === player)
  if (who === undefined || !isIn(world, who)) return { ok: false, error: 'out' }
  const owner = world.owners[country]
  if (owner?.kind !== 'player' || owner.id !== player) return { ok: false, error: 'not-yours' }
  if (who.country === country) return { ok: false, error: 'start' }
  if (squireOf(world, country) !== null) return { ok: false, error: 'already' }
  return { ok: true, world: { ...world, squires: [...(world.squires ?? []), country] } }
}

/**
 * How a squire plays: the level of its own country, and the character of the leader when a bot
 * country leads (`leader`), or its own country's when a person leads (`leader` null, a person has
 * none). Null for a country that isn't on the map.
 */
export function helperBot(
  map: WorldMap,
  helper: CountryCode,
  leader: CountryCode | null,
): HelperBot | null {
  const own = countryOf(map, helper)
  if (own === undefined) return null
  const leading = leader === null ? own : countryOf(map, leader)
  return leading === undefined ? null : { level: own.level, character: leading.character }
}

/**
 * Who helps each side in an attack on a country: the attacker's helper as they chose it (`helper`),
 * and the defender's, which `helperOfDefender` says. `checkAttack` says whether the choice is
 * allowed; this only answers.
 */
export function helpersOf(
  world: World,
  map: WorldMap,
  country: CountryCode,
  helper: CountryCode | null = null,
): Helpers {
  return { attacker: helper, defender: helperOfDefender(world, map, country) }
}

/**
 * Who helps the defender of a country: against a player nobody; against a bot country the country
 * itself when it is a squire of its holder (its holder plays for the win), and otherwise the
 * strongest squire of the bot country that holds it.
 */
function helperOfDefender(world: World, map: WorldMap, country: CountryCode): CountryCode | null {
  const owner = world.owners[country]
  if (owner?.kind !== 'bot') return null
  return squireOf(world, country) === null
    ? strongestSquire(playedMap(world, map), squiresOf(world, owner))
    : country
}

/** The names that stay after a battle: those of countries that still have the same owner. */
function keptSquires(
  world: World,
  owners: Readonly<Record<CountryCode, Owner>>,
): readonly CountryCode[] | undefined {
  if (world.squires === undefined) return undefined
  return world.squires.filter((code) => {
    const before = world.owners[code]
    const after = owners[code]
    return (
      before !== undefined &&
      after !== undefined &&
      before.kind === 'player' &&
      after.kind === 'player' &&
      before.id === after.id
    )
  })
}

/**
 * How many days a world lasted, from the day it began to the day it ended (or `now`, while it goes
 * on), counted on the calendar in the Netherlands as Statistieken does: 0 when it ended on the day
 * it began.
 */
export function worldDays(world: World, now: number): number {
  return dayNumber(world.endedAt ?? now) - dayNumber(world.startedAt)
}

function countryOf(map: WorldMap, code: CountryCode): WorldCountry | undefined {
  return map.find((country) => country.code === code)
}

/** The player who owns every country, if one does. */
function soleOwner(owners: Readonly<Record<CountryCode, Owner>>): string | null {
  const all = Object.values(owners)
  const first = all[0]
  if (first?.kind !== 'player') return null
  return all.every((owner) => owner.kind === 'player' && owner.id === first.id) ? first.id : null
}
