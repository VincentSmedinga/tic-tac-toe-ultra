/**
 * A country of the world, as `scripts/world-map.ts` writes them into `countries.ts`, and its level.
 * The data, the build and the rules of the graph: docs/architecture/world.md.
 */
import type { BotLevel } from '../game/index.ts'
import type { CountryCode } from './countries.ts'

export interface Country {
  /** ISO 3166 alpha-3, and `KOS` for Kosovo. */
  readonly code: CountryCode
  /** Its land in km², measured on the full-detail map in an equal-area projection, rounded. */
  readonly km2: number
  /** How well it plays as a bot, from its land: `levelOf`. */
  readonly level: BotLevel
  /** The countries it borders over land, by code. */
  readonly land: readonly CountryCode[]
  /** The countries it borders only over sea (never one that is also in `land`), by code. */
  readonly sea: readonly CountryCode[]
}

/** A country with less land than this is easy (Makkelijk). */
export const EASY_BELOW_KM2 = 55_000

/** A country with more land than this is hard (Moeilijk); in between it is medium (Gemiddeld). */
export const HARD_ABOVE_KM2 = 250_000

/** The level of a country with this much land, in km². */
export function levelOf(km2: number): BotLevel {
  if (km2 < EASY_BELOW_KM2) return 'easy'
  return km2 > HARD_ABOVE_KM2 ? 'hard' : 'medium'
}

/** Every country it borders, over land or sea. */
export function neighboursOf(country: Country): readonly CountryCode[] {
  return [...country.land, ...country.sea]
}

/**
 * The id of the land outside the world in the map (the Middle East, the Caucasus, Greenland and
 * Russia east of 60° E): it is drawn and claims sea, but it is nobody's neighbour.
 */
export const OUTSIDE = 'OUT'
