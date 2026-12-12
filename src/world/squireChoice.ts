/**
 * Which squire goes with you in an attack (issue #200), from the rules of a world: who your squires
 * are, the strongest first, and who goes when you don't choose. No browser APIs.
 */
import { squireOf, squiresOf, strongestSquire } from '../../shared/world/rules.ts'
import type { CountryCode, World, WorldMap } from '../../shared/world/rules.ts'

/** Your squires, the strongest first, in the order `strongestSquire` of the rules picks them. */
export function squiresByStrength(world: World, map: WorldMap, me: string): CountryCode[] {
  let rest = squiresOf(world, { kind: 'player', id: me })
  const ordered: CountryCode[] = []
  let next = strongestSquire(map, rest)
  while (next !== null) {
    const taken: CountryCode = next
    ordered.push(taken)
    rest = rest.filter((code) => code !== taken)
    next = strongestSquire(map, rest)
  }
  return ordered
}

/**
 * The squire that goes with you when you choose nobody else: your strongest, against a bot country.
 * Against a player's country squires don't play.
 */
export function defaultHelper(
  world: World,
  map: WorldMap,
  me: string,
  country: CountryCode,
): CountryCode | null {
  if (world.owners[country]?.kind !== 'bot') return null
  return strongestSquire(map, squiresOf(world, { kind: 'player', id: me }))
}

/** Your countries you can still name a squire: not the one you began in, and not one already. */
export function nameable(world: World, me: string, mine: readonly CountryCode[]): CountryCode[] {
  const start = world.players.find(({ id }) => id === me)?.country
  return mine.filter((code) => code !== start && squireOf(world, code) === null)
}
