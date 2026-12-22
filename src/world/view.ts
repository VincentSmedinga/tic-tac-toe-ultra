/**
 * What the world screen needs to know about every country, worked out from the world of the rules
 * (`shared/world/rules.ts`): who holds it, and whether it can be attacked (or, when somebody
 * chooses where to begin, chosen). No browser APIs: `view.test.ts`.
 */
import type { BotCharacter, BotLevel } from '../../shared/game/index.ts'
import { areNeighbours, checkAttack, nearbyStart } from '../../shared/world/rules.ts'
import type {
  AttackError,
  CountryCode,
  World,
  WorldMap,
  WorldPlayer,
} from '../../shared/world/rules.ts'
import { startDifficulty } from '../../shared/world/start.ts'
import type { StartDifficulty } from '../../shared/world/start.ts'
import type { ShapeId } from '../shapes/shapes.ts'

/** Who holds a country. A bot country holds itself, or one it took from somebody. */
export type Holder =
  | { readonly kind: 'me' }
  | {
      readonly kind: 'player'
      readonly id: string
      readonly shape: ShapeId
      readonly name: string
      /** This player isn't there now: their countries are locked. */
      readonly away: boolean
    }
  | { readonly kind: 'bot'; readonly country: CountryCode }

export interface CountryState {
  readonly code: CountryCode
  readonly level: BotLevel
  readonly character: BotCharacter
  readonly holder: Holder
  /** It can be attacked now, or, when somebody is choosing where to begin, chosen. */
  readonly open: boolean
  /** Why it can't be attacked, for a country that isn't yours; `near` when choosing where to begin. */
  readonly blocked: AttackError | 'near' | null
  /**
   * While players choose where to begin: the country of another player that this one borders, and
   * whose it is. Nobody may begin here (issue #258); `open` is false.
   */
  readonly near?: { readonly country: CountryCode; readonly name: string }
  /** How hard it is to begin in; only while you choose where to begin, on the world screen. */
  readonly start?: StartDifficulty
}

export interface WorldView {
  readonly states: ReadonlyMap<CountryCode, CountryState>
  /** Your countries, in the order of the map. */
  readonly mine: readonly CountryCode[]
  /** The countries that are open, in the order of the map. */
  readonly open: readonly CountryCode[]
}

/** A country somebody has chosen to begin in, while the players choose (docs/plan.md, World). */
export interface Taken {
  readonly country: CountryCode
  readonly shape: ShapeId
  readonly name: string
}

function playerHolder(
  player: WorldPlayer | undefined,
  me: string,
  id: string,
  present: ReadonlySet<string>,
): Holder {
  if (id === me) return { kind: 'me' }
  return {
    kind: 'player',
    id,
    shape: player?.shape ?? 'cross',
    name: player?.name ?? '',
    away: !present.has(id),
  }
}

/** The countries of a world played now, from the point of view of the player `me`. */
export function viewWorld(
  world: World,
  map: WorldMap,
  me: string,
  present: ReadonlySet<string> = new Set(world.players.map(({ id }) => id)),
): WorldView {
  const states = new Map<CountryCode, CountryState>()
  const mine: CountryCode[] = []
  const open: CountryCode[] = []
  for (const { code, level, character } of map) {
    const owner = world.owners[code]
    const holder: Holder =
      owner?.kind === 'player'
        ? playerHolder(
            world.players.find(({ id }) => id === owner.id),
            me,
            owner.id,
            present,
          )
        : { kind: 'bot', country: owner?.country ?? code }
    const checked = checkAttack(world, map, me, code, present)
    states.set(code, {
      code,
      level,
      character,
      holder,
      open: checked.ok,
      blocked: checked.ok ? null : checked.error,
    })
    if (holder.kind === 'me') mine.push(code)
    if (checked.ok) open.push(code)
  }
  return { states, mine, open }
}

/**
 * The countries while somebody chooses where to begin: every one is open unless it is taken or
 * borders a country that is (`near`, issue #258). The small map of the lobby leaves `near` out.
 */
export function viewChoice(
  map: WorldMap,
  taken: readonly Taken[] = [],
  withNear = true,
): WorldView {
  const states = new Map<CountryCode, CountryState>()
  const open: CountryCode[] = []
  const held = taken.map(({ country }) => country)
  for (const { code, level, character } of map) {
    const by = taken.find(({ country }) => country === code)
    const nearTo = by || !withNear ? null : nearbyStart(map, code, held)
    const nearBy = taken.find(({ country }) => country === nearTo)
    if (nearTo !== null && nearBy) {
      states.set(code, {
        code,
        level,
        character,
        holder: { kind: 'bot', country: code },
        open: false,
        blocked: 'near',
        near: { country: nearTo, name: nearBy.name },
      })
      continue
    }
    states.set(code, {
      code,
      level,
      character,
      holder: by
        ? { kind: 'player', id: code, shape: by.shape, name: by.name, away: false }
        : { kind: 'bot', country: code },
      open: !by,
      blocked: by ? 'locked' : null,
    })
    if (!by) open.push(code)
  }
  return { states, mine: [], open }
}

/**
 * The countries as the choose mode of the world screen has them: every one with how hard it is to
 * begin in (issue #213), which the screen shows and colours instead of its bot's strength and
 * character. The small maps (the lobby's) keep the bot levels: they use `viewChoice`.
 */
export function viewStart(map: WorldMap, taken: readonly Taken[] = []): WorldView {
  const view = viewChoice(map, taken)
  const states = new Map(
    [...view.states].map(([code, state]) => [
      code,
      { ...state, start: startDifficulty(map, code) },
    ]),
  )
  return { ...view, states }
}

const LEVEL_ORDER: Readonly<Record<BotLevel, number>> = { easy: 0, medium: 1, hard: 2 }

/** Sorts by name in a language, with the countries of a level before those of a harder one. */
export function sortCountries(
  codes: readonly CountryCode[],
  levelOf: (code: CountryCode) => BotLevel,
  nameOf: (code: CountryCode) => string,
  locale: string,
  byLevel: boolean,
): CountryCode[] {
  const collator = new Intl.Collator(locale)
  return [...codes].sort(
    (a, b) =>
      (byLevel ? LEVEL_ORDER[levelOf(a)] - LEVEL_ORDER[levelOf(b)] : 0) ||
      collator.compare(nameOf(a), nameOf(b)),
  )
}

/**
 * The easiest country you can attack that borders this one: "Verover eerst Duitsland", for a
 * country you don't border yet. `sorted` is the open countries, easiest first.
 */
export function stepTowards(
  map: WorldMap,
  sorted: readonly CountryCode[],
  code: CountryCode,
): CountryCode | null {
  return sorted.find((open) => areNeighbours(map, open, code)) ?? null
}

/** Which of your countries a country borders, over land or sea. */
export function mineBordering(
  map: WorldMap,
  mine: readonly CountryCode[],
  code: CountryCode,
): CountryCode[] {
  return mine.filter((own) => areNeighbours(map, own, code))
}
