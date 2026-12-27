/**
 * The maps a world can be played on, by id: each is a map's countries with their characters, as the
 * rules take it (`WorldMap`). Their drawings are loaded apart, never imported (`map.test.ts`).
 */
import { ASIA } from './asia.ts'
import { EURASIA } from './eurasia.ts'
import { EUROPE } from './europe.ts'
import type { WorldMap } from './rules.ts'

export const MAP_IDS = ['europe', 'asia', 'eurasia'] as const

export type MapId = (typeof MAP_IDS)[number]

export const WORLD_MAPS: Readonly<Record<MapId, WorldMap>> = {
  europe: EUROPE,
  asia: ASIA,
  eurasia: EURASIA,
}
