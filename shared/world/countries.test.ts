import { describe, expect, it } from 'vitest'
import { COUNTRIES, COUNTRY_CODES } from './countries.ts'
import type { CountryCode } from './countries.ts'
import { EUROPE_LEVELS, levelOf, neighboursOf } from './country.ts'
import type { Country } from './country.ts'

const byCode = new Map<CountryCode, Country>(COUNTRIES.map((country) => [country.code, country]))
const country = (code: CountryCode): Country => {
  const found = byCode.get(code)
  if (!found) throw new Error(`no ${code}`)
  return found
}

describe('the countries of the world (made by scripts/world-map.ts)', () => {
  it('are 47, each once, in the order of their codes', () => {
    expect(COUNTRIES).toHaveLength(47)
    expect(COUNTRIES.map((c) => c.code)).toEqual([...COUNTRY_CODES])
    expect([...COUNTRY_CODES].sort()).toEqual([...COUNTRY_CODES])
    expect(byCode.size).toBe(47)
  })

  it('have 129 borders, each found from both sides, over land or over sea', () => {
    const borders = new Set<string>()
    for (const { code, land, sea } of COUNTRIES) {
      for (const other of land) {
        expect(country(other).land, `${other} borders ${code} over land`).toContain(code)
        borders.add([code, other].sort().join('-'))
      }
      for (const other of sea) {
        expect(country(other).sea, `${other} borders ${code} over sea`).toContain(code)
        borders.add([code, other].sort().join('-'))
      }
      expect(
        land.filter((other) => sea.includes(other)),
        code,
      ).toEqual([])
      expect(neighboursOf(country(code)), code).not.toContain(code)
    }
    expect(borders.size).toBe(129)
  })

  it('give every country at least two neighbours', () => {
    for (const c of COUNTRIES) expect(neighboursOf(c).length, c.code).toBeGreaterThanOrEqual(2)
  })

  it('are one connected graph: every country can be reached from any other', () => {
    const reached = new Set<CountryCode>(['NLD'])
    const queue: CountryCode[] = ['NLD']
    for (let code = queue.shift(); code; code = queue.shift()) {
      for (const other of neighboursOf(country(code))) {
        if (!reached.has(other)) {
          reached.add(other)
          queue.push(other)
        }
      }
    }
    expect(reached.size).toBe(47)
  })

  it('have a level from their land: 16 easy, 16 medium and 15 hard', () => {
    for (const c of COUNTRIES) expect(c.level, c.code).toBe(levelOf(c.km2, EUROPE_LEVELS))
    const count = (level: string) => COUNTRIES.filter((c) => c.level === level).length
    expect([count('easy'), count('medium'), count('hard')]).toEqual([16, 16, 15])
  })

  it('follow the decisions on the borders (docs/plan.md, World)', () => {
    // Kosovo is a country of its own, bordering Serbia over land.
    expect(country('KOS').land).toContain('SRB')
    // Northern Cyprus belongs to Cyprus, so Cyprus borders only over sea.
    expect(country('CYP')).toMatchObject({ land: [], sea: ['EGY', 'TUR'] })
    // Gibraltar belongs to Spain, so Spain and the UK don't meet.
    expect(neighboursOf(country('ESP'))).not.toContain('GBR')
    // Western Sahara belongs to Morocco, and Spain's Ceuta and Melilla border it over land.
    expect(country('MAR').land).toEqual(['DZA', 'ESP'])
    // Crimea belongs to Ukraine.
    expect(country('UKR').km2).toBeGreaterThan(590_000)
    // Malta, the smallest, reaches its neighbours over sea.
    expect(country('MLT')).toMatchObject({ land: [], sea: ['ITA', 'LBY', 'TUN'] })
  })
})

describe('levelOf in Europe', () => {
  it('is easy under 55,000 km², medium up to 250,000 km² and hard above', () => {
    expect(EUROPE_LEVELS).toEqual({ easyBelow: 55_000, hardAbove: 250_000 })
    expect(levelOf(54_999, EUROPE_LEVELS)).toBe('easy')
    expect(levelOf(55_000, EUROPE_LEVELS)).toBe('medium')
    expect(levelOf(250_000, EUROPE_LEVELS)).toBe('medium')
    expect(levelOf(250_001, EUROPE_LEVELS)).toBe('hard')
  })
})
