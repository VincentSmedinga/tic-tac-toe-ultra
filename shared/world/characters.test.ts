import { describe, expect, it } from 'vitest'
import { BOT_CHARACTERS } from '../game/index.ts'
import { CHARACTERS, COUNTRIES_BY_CHARACTER } from './characters.ts'

/**
 * The 47 countries of the world (docs/plan.md, World), by their ISO 3166 alpha-3 code and `KOS`
 * for Kosovo. Once the map's module is in `shared/world/`, this list can be its countries.
 */
const COUNTRIES = [
  'ALB', 'DZA', 'AUT', 'BLR', 'BEL', 'BIH', 'BGR', 'HRV', 'CYP', 'CZE', 'DNK', 'EGY', 'EST', 'FIN',
  'FRA', 'DEU', 'GRC', 'HUN', 'ISL', 'IRL', 'ITA', 'KOS', 'LVA', 'LBY', 'LTU', 'LUX', 'MLT', 'MDA',
  'MNE', 'MAR', 'NLD', 'MKD', 'NOR', 'POL', 'PRT', 'ROU', 'RUS', 'SRB', 'SVK', 'SVN', 'ESP', 'SWE',
  'CHE', 'TUN', 'TUR', 'UKR', 'GBR',
] // prettier-ignore

describe('the characters of the countries', () => {
  it('gives every country of the world exactly one character, and no other country any', () => {
    expect(COUNTRIES).toHaveLength(47)
    const listed = Object.values(COUNTRIES_BY_CHARACTER).flat()
    expect([...listed].sort()).toEqual([...COUNTRIES].sort())
    for (const code of COUNTRIES) expect(BOT_CHARACTERS).toContain(CHARACTERS[code])
  })

  it('is the table the family filled in', () => {
    expect(
      Object.fromEntries(
        Object.entries(COUNTRIES_BY_CHARACTER).map(([character, codes]) => [
          character,
          codes.length,
        ]),
      ),
    ).toEqual({ balanced: 16, defender: 13, attacker: 10, wild: 8 })
    expect(CHARACTERS.FRA).toBe('wild')
    expect(CHARACTERS.NLD).toBe('defender')
    expect(CHARACTERS.DEU).toBe('attacker')
    expect(CHARACTERS.KOS).toBe('balanced')
  })
})
