/**
 * The map of Asia: the 48 countries of `asia-countries.ts` with the character of each from
 * `characters.ts`, as the rules take it (`WorldMap`). The rules themselves work on any map.
 */
import { ASIA_COUNTRIES } from './asia-countries.ts'
import { withCharacters } from './characters.ts'
import type { WorldMap } from './rules.ts'

export const ASIA: WorldMap = withCharacters(ASIA_COUNTRIES)
