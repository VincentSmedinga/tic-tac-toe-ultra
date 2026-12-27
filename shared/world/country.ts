/**
 * A country of a map, as `scripts/world-map.ts` writes them into the map's module (`countries.ts`
 * for Europe, `asia-countries.ts` for Asia, `eurasia-countries.ts` for Eurasia), and its level. The data, the build and the rules of
 * the graph: docs/architecture/world.md.
 */
import type { BotLevel } from '../game/index.ts'
import type { CountryCode } from './countries.ts'

export interface Country<Code extends string = CountryCode> {
  /** ISO 3166 alpha-3, and `KOS` for Kosovo. */
  readonly code: Code
  /** Its land in km², measured on the full-detail map in an equal-area projection, rounded. */
  readonly km2: number
  /** How well it plays as a bot, from its land and its map's thresholds: `levelOf`. */
  readonly level: BotLevel
  /** The countries it borders over land, by code. */
  readonly land: readonly Code[]
  /** The countries it borders only over sea (never one that is also in `land`), by code. */
  readonly sea: readonly Code[]
}

/** The thresholds of a map's levels, in km² of land, so that its countries fall into three. */
export interface Levels {
  /** A country with less land than this is easy (Makkelijk). */
  readonly easyBelow: number
  /** A country with more land than this is hard (Moeilijk); in between it is medium (Gemiddeld). */
  readonly hardAbove: number
}

/** Europe's levels: 16 easy, 16 medium and 15 hard. */
export const EUROPE_LEVELS: Levels = { easyBelow: 55_000, hardAbove: 250_000 }

/** Asia's levels: 16 easy, 16 medium and 16 hard. */
export const ASIA_LEVELS: Levels = { easyBelow: 80_000, hardAbove: 400_000 }

/** Eurasia's levels (the 93 countries of both maps): 31 easy, 31 medium and 31 hard. */
export const EURASIA_LEVELS: Levels = { easyBelow: 65_000, hardAbove: 320_000 }

/** The level of a country with this much land, in km², by its map's thresholds. */
export function levelOf(km2: number, { easyBelow, hardAbove }: Levels): BotLevel {
  if (km2 < easyBelow) return 'easy'
  return km2 > hardAbove ? 'hard' : 'medium'
}

/** Every country it borders, over land or sea. */
export function neighboursOf<Code extends string>(country: Country<Code>): readonly Code[] {
  return [...country.land, ...country.sea]
}

/**
 * The id of the land outside the map in each map's drawing: drawn, hatched, and claiming sea, but
 * nobody's neighbour. In Europe the Middle East, the Caucasus, Greenland and Russia east of 60° E;
 * in Asia all of Russia, Africa, the rest of Europe, Papua New Guinea and Australia; in Eurasia
 * Africa south of Egypt and Algeria, Greenland, the Americas, Papua New Guinea and Australia.
 */
export const OUTSIDE = 'OUT'
