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

/** How many players a world takes: one alone, two to eight together. */
export const WORLD_PLAYERS = { min: 1, max: 8 } as const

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
}

/** A battle that is going on. */
export interface Fight {
  readonly country: CountryCode
  readonly attacker: string
  readonly defender: Owner
  /** When it began, in milliseconds since 1970. */
  readonly since: number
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
 * going on for it or with whoever owns it or with the attacker as defender (`busy`), or its owner
 * isn't there (`locked`).
 */
export type AttackError = 'world-over' | 'out' | 'own' | 'not-neighbour' | 'busy' | 'locked'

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
    players,
    now,
  }: {
    readonly field?: FieldSettings
    readonly players: readonly NewPlayer[]
    readonly now: number
  },
):
  | { readonly ok: true; readonly world: World }
  | { readonly ok: false; readonly error: WorldError } {
  if (!isWorldField(field)) return { ok: false, error: 'field' }
  const distinct = (values: readonly string[]) => new Set(values).size === values.length
  if (
    players.length < WORLD_PLAYERS.min ||
    players.length > WORLD_PLAYERS.max ||
    !distinct(players.map(({ id }) => id)) ||
    !distinct(players.map(({ shape }) => shape))
  ) {
    return { ok: false, error: 'players' }
  }
  const countries = players.map(({ country }) => country)
  if (!distinct(countries) || !countries.every((code) => countryOf(map, code))) {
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
    },
  }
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
  return { kind: 'bot', country: bot.code, level: bot.level, character: bot.character }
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
  return { ok: true, defender }
}

/**
 * Begins a battle for a country, when `checkAttack` allows it. A battle the attacker began before
 * and never finished is dropped: it changes nothing.
 */
export function startBattle(
  world: World,
  map: WorldMap,
  attacker: string,
  country: CountryCode,
  present: ReadonlySet<string>,
  now: number,
):
  | { readonly ok: true; readonly world: World; readonly defender: Defender }
  | { readonly ok: false; readonly error: AttackError } {
  const checked = checkAttack(world, map, attacker, country, present)
  if (!checked.ok) return checked
  const owner = world.owners[country]
  if (owner === undefined) return { ok: false, error: 'not-neighbour' }
  const fights = [
    ...world.fights.filter((fight) => fight.attacker !== attacker),
    { country, attacker, defender: owner, since: now },
  ]
  return { ok: true, world: { ...world, fights }, defender: checked.defender }
}

/**
 * Ends the battle the attacker is fighting for a country, with its result and the id of the
 * stored game. The attacker who wins gets the country; the attacker who loses loses a life and no
 * country, and with the last one all their countries go to whoever defended and they are out. A
 * draw changes nothing, and a defender never loses a life, though a player who loses their last
 * country while defending is out. Then the world is won when one player owns every country, and
 * over when every player is out.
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

  const battle: Battle = { country, attacker, defender: fight.defender, result, gameId, at: now }
  const winner = soleOwner(owners)
  const over = winner !== null || !players.some((player) => isIn({ owners }, player))
  return {
    ok: true,
    world: {
      ...world,
      players,
      owners,
      battles: [...world.battles, battle],
      fights: over ? [] : world.fights.filter((each) => each !== fight),
      endedAt: over ? now : null,
      winner,
    },
  }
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
