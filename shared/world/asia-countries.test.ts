import { describe, expect, it } from 'vitest'
import { ASIA_COUNTRIES, ASIA_COUNTRY_CODES } from './asia-countries.ts'
import type { AsiaCountryCode } from './asia-countries.ts'
import { COUNTRIES } from './countries.ts'
import { ASIA_LEVELS, levelOf, neighboursOf } from './country.ts'
import type { Country } from './country.ts'

type AsiaCountry = Country<AsiaCountryCode>

const byCode = new Map<AsiaCountryCode, AsiaCountry>(ASIA_COUNTRIES.map((c) => [c.code, c]))
const country = (code: AsiaCountryCode): AsiaCountry => {
  const found = byCode.get(code)
  if (!found) throw new Error(`no ${code}`)
  return found
}

/** The countries whose only other neighbours are outside the map (docs/plan.md, World). */
const ONE_NEIGHBOUR = { BRN: 'MYS', MNG: 'CHN', TLS: 'IDN' } as const

describe('the countries of Asia (made by scripts/world-map.ts)', () => {
  it('are 48, each once, in the order of their codes', () => {
    expect(ASIA_COUNTRIES).toHaveLength(48)
    expect(ASIA_COUNTRIES.map((c) => c.code)).toEqual([...ASIA_COUNTRY_CODES])
    expect([...ASIA_COUNTRY_CODES].sort()).toEqual([...ASIA_COUNTRY_CODES])
    expect(byCode.size).toBe(48)
  })

  it('have 114 borders, 76 of them over land, each found from both sides', () => {
    const borders = new Set<string>()
    const overLand = new Set<string>()
    for (const { code, land, sea } of ASIA_COUNTRIES) {
      for (const other of land) {
        expect(country(other).land, `${other} borders ${code} over land`).toContain(code)
        borders.add([code, other].sort().join('-'))
        overLand.add([code, other].sort().join('-'))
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
    expect(borders.size).toBe(114)
    expect(overLand.size).toBe(76)
  })

  it('give every country at least two neighbours, except Brunei, Mongolia and Timor-Leste', () => {
    for (const c of ASIA_COUNTRIES) {
      const only = (ONE_NEIGHBOUR as Partial<Record<AsiaCountryCode, AsiaCountryCode>>)[c.code]
      if (only) expect(neighboursOf(c), c.code).toEqual([only])
      else expect(neighboursOf(c).length, c.code).toBeGreaterThanOrEqual(2)
    }
  })

  it('are one connected graph: every country can be reached from any other', () => {
    const reached = new Set<AsiaCountryCode>(['TUR'])
    const queue: AsiaCountryCode[] = ['TUR']
    for (let code = queue.shift(); code; code = queue.shift()) {
      for (const other of neighboursOf(country(code))) {
        if (!reached.has(other)) {
          reached.add(other)
          queue.push(other)
        }
      }
    }
    expect(reached.size).toBe(48)
  })

  it("have a level from their land by Asia's thresholds: 16 easy, 16 medium and 16 hard", () => {
    for (const c of ASIA_COUNTRIES) expect(c.level, c.code).toBe(levelOf(c.km2, ASIA_LEVELS))
    const count = (level: string) => ASIA_COUNTRIES.filter((c) => c.level === level).length
    expect([count('easy'), count('medium'), count('hard')]).toEqual([16, 16, 16])
  })

  it('give Turkey and Cyprus the same level as in Europe', () => {
    for (const code of ['TUR', 'CYP'] as const) {
      expect(country(code).level, code).toBe(COUNTRIES.find((c) => c.code === code)?.level)
    }
    expect(country('TUR').level).toBe('hard')
    expect(country('CYP').level).toBe('easy')
  })

  it('follow the decisions on the borders (docs/plan.md, World)', () => {
    // The Golan Heights go to Syria, so Israel and Syria border each other over land.
    expect(country('ISR').land).toContain('SYR')
    expect(country('SYR').km2).toBeGreaterThan(186_000)
    // Palestine is `PSE`, its ISO code, and borders Israel and Jordan over land.
    expect(country('PSE')).toMatchObject({ land: ['ISR', 'JOR'], sea: [] })
    // Northern Cyprus belongs to Cyprus, so Cyprus borders only over sea.
    expect(country('CYP').land).toEqual([])
    // Hong Kong and Macau belong to China; Taiwan is a country of its own.
    expect(country('TWN').sea).toContain('CHN')
    // Singapore and Bahrain are countries of their own, reached over sea.
    expect(country('SGP')).toMatchObject({ land: [], sea: ['IDN', 'MYS'] })
    expect(country('BHR')).toMatchObject({ land: [], sea: ['QAT', 'SAU'] })
    // Russia is outside the map, so the Caspian makes Azerbaijan a neighbour of Kazakhstan.
    expect(country('AZE').sea).toEqual(['KAZ', 'TKM'])
    // The Andaman and Nicobar Islands are kept: India borders Indonesia and Thailand over sea.
    expect(country('IND').sea).toEqual(expect.arrayContaining(['IDN', 'THA']))
  })
})

describe('levelOf in Asia', () => {
  it('is easy under 80,000 km², medium up to 400,000 km² and hard above', () => {
    expect(ASIA_LEVELS).toEqual({ easyBelow: 80_000, hardAbove: 400_000 })
    expect(levelOf(79_999, ASIA_LEVELS)).toBe('easy')
    expect(levelOf(80_000, ASIA_LEVELS)).toBe('medium')
    expect(levelOf(400_000, ASIA_LEVELS)).toBe('medium')
    expect(levelOf(400_001, ASIA_LEVELS)).toBe('hard')
  })
})
