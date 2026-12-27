/**
 * The map of Eurasia: the 93 countries of `eurasia-countries.ts` with the character of each from
 * `characters.ts`, as the rules take it (`WorldMap`). It is not a map to play on yet (`MAP_IDS`).
 */
import { withCharacters } from './characters.ts'
import { EURASIA_COUNTRIES } from './eurasia-countries.ts'
import type { WorldMap } from './rules.ts'

export const EURASIA: WorldMap = withCharacters(EURASIA_COUNTRIES)
