/**
 * The map a world is played on: the 47 countries of `countries.ts` with the character of each from
 * `characters.ts`, as the rules take it (`WorldMap`). The rules themselves work on any map.
 */
import { CHARACTERS } from './characters.ts'
import { COUNTRIES } from './countries.ts'
import type { WorldMap } from './rules.ts'

export const EUROPE: WorldMap = COUNTRIES.map(({ code, level, land, sea }) => {
  const character = CHARACTERS[code]
  if (character === undefined) throw new Error(`${code} has no character in characters.ts`)
  return { code, level, character, land, sea }
})
