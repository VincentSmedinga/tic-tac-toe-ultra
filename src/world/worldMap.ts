import type { BotCharacter } from '../../shared/game/index.ts'
import { COUNTRIES } from '../../shared/world/countries.ts'
import { CHARACTERS } from '../../shared/world/characters.ts'
import type { WorldMap } from '../../shared/world/rules.ts'

/** The countries of the world as the rules need them: the 47, with the family's characters. */
export const WORLD_MAP: WorldMap = COUNTRIES.map(({ code, level, land, sea }) => ({
  code,
  level,
  character: (CHARACTERS[code] ?? 'balanced') satisfies BotCharacter,
  land,
  sea,
}))
