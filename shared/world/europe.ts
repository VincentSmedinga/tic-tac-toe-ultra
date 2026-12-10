/**
 * The map of Europe: the 47 countries of `countries.ts` with the character of each from
 * `characters.ts`, as the rules take it (`WorldMap`). The rules themselves work on any map.
 */
import { withCharacters } from './characters.ts'
import { COUNTRIES } from './countries.ts'
import type { WorldMap } from './rules.ts'

export const EUROPE: WorldMap = withCharacters(COUNTRIES)
