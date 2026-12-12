/**
 * Who is whose squire, as the world screens show it: every squire of a world with its leader and
 * the country a line to the leader goes to. The rules say what a squire is (`squireOf` and
 * `nameSquire` in `shared/world/rules.ts`). No browser APIs: `squires.test.ts`.
 */
import { nameSquire, squireOf } from '../../shared/world/rules.ts'
import type { CountryCode, Owner, World } from '../../shared/world/rules.ts'

export interface Squire {
  readonly code: CountryCode
  /** A player who named it, or the bot country that took it. */
  readonly leader: Owner
  /**
   * The leader's own country: the bot country, or the one the player began in for as long as it is
   * theirs; null when it isn't, and then nothing joins the squire to its leader on the map.
   */
  readonly home: CountryCode | null
}

function homeOf(world: World, leader: Owner): CountryCode | null {
  if (leader.kind === 'bot') return leader.country
  const start = world.players.find(({ id }) => id === leader.id)?.country
  if (start === undefined) return null
  const owner = world.owners[start]
  return owner?.kind === 'player' && owner.id === leader.id ? start : null
}

/** Every squire of a world, by its code. */
export function squiresIn(world: World): ReadonlyMap<CountryCode, Squire> {
  const squires = new Map<CountryCode, Squire>()
  for (const code of Object.keys(world.owners)) {
    const leader = squireOf(world, code)
    if (leader) squires.set(code, { code, leader, home: homeOf(world, leader) })
  }
  return squires
}

/** The squires of the player `me`. */
export function mySquires(
  squires: ReadonlyMap<CountryCode, Squire>,
  me: string,
): ReadonlySet<CountryCode> {
  return new Set(
    [...squires.values()]
      .filter(({ leader }) => leader.kind === 'player' && leader.id === me)
      .map(({ code }) => code),
  )
}

/**
 * The squires of the bot country `country`, when a bot holds it: the countries that bot took. A
 * country a player has conquered has no bot to lead any more, as far as its card is concerned.
 */
export function botSquires(
  world: World,
  squires: ReadonlyMap<CountryCode, Squire>,
  country: CountryCode,
): readonly CountryCode[] {
  if (world.owners[country]?.kind !== 'bot') return []
  return [...squires.values()]
    .filter(({ leader }) => leader.kind === 'bot' && leader.country === country)
    .map(({ code }) => code)
}

/** Whether `me` can name a country a squire now, as the rules would answer it. */
export function canName(world: World, me: string, country: CountryCode): boolean {
  return nameSquire(world, me, country).ok
}
