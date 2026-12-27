import { describe, expect, it } from 'vitest'
import { BOT_CHARACTERS } from '../game/index.ts'
import { ASIA_COUNTRY_CODES } from './asia-countries.ts'
import { CHARACTERS, COUNTRIES_BY_CHARACTER } from './characters.ts'
import { COUNTRY_CODES } from './countries.ts'
import { EURASIA_COUNTRY_CODES } from './eurasia-countries.ts'

/** The countries of both maps, once each: Turkey and Cyprus are on both. */
const COUNTRIES = [...new Set<string>([...COUNTRY_CODES, ...ASIA_COUNTRY_CODES])]

describe('the characters of the countries', () => {
  it('gives every country of every map exactly one character, and no other country any', () => {
    expect(COUNTRIES).toHaveLength(47 + 48 - 2)
    const listed = Object.values(COUNTRIES_BY_CHARACTER).flat()
    expect([...listed].sort()).toEqual([...COUNTRIES].sort())
    for (const code of COUNTRIES) expect(BOT_CHARACTERS).toContain(CHARACTERS[code])
  })

  it('covers the 93 countries of Eurasia, which are those of both maps', () => {
    expect([...EURASIA_COUNTRY_CODES].sort()).toEqual([...COUNTRIES].sort())
  })

  it('is the table the family filled in', () => {
    expect(
      Object.fromEntries(
        Object.entries(COUNTRIES_BY_CHARACTER).map(([character, codes]) => [
          character,
          codes.length,
        ]),
      ),
    ).toEqual({
      balanced: 16 + 14,
      defender: 11 + 12,
      attacker: 10 + 10,
      wild: 8 + 9,
      builder: 2 + 1,
    })
    expect(CHARACTERS.FRA).toBe('wild')
    expect(CHARACTERS.NLD).toBe('builder')
    expect(CHARACTERS.EGY).toBe('builder')
    expect(CHARACTERS.DEU).toBe('attacker')
    expect(CHARACTERS.KOS).toBe('balanced')
    // Asia, with Turkey and Cyprus keeping the character they have in Europe.
    expect(CHARACTERS.TUR).toBe('wild')
    expect(CHARACTERS.CYP).toBe('attacker')
    expect(CHARACTERS.CHN).toBe('builder')
    expect(CHARACTERS.MNG).toBe('defender')
    expect(CHARACTERS.PSE).toBe('balanced')
    expect(CHARACTERS.TWN).toBe('wild')
  })
})
