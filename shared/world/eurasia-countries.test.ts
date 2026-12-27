import { describe, expect, it } from 'vitest'
import { ASIA_COUNTRIES } from './asia-countries.ts'
import { COUNTRIES } from './countries.ts'
import { EURASIA_LEVELS, levelOf, neighboursOf } from './country.ts'
import type { Country } from './country.ts'
import { EURASIA_COUNTRIES, EURASIA_COUNTRY_CODES } from './eurasia-countries.ts'
import type { EurasiaCountryCode } from './eurasia-countries.ts'

type EurasiaCountry = Country<EurasiaCountryCode>

const byCode = new Map<EurasiaCountryCode, EurasiaCountry>(
  EURASIA_COUNTRIES.map((c) => [c.code, c]),
)
const country = (code: EurasiaCountryCode): EurasiaCountry => {
  const found = byCode.get(code)
  if (!found) throw new Error(`no ${code}`)
  return found
}

/** The countries whose only other neighbours are outside the map (docs/plan.md, World). */
const ONE_NEIGHBOUR = { BRN: 'MYS', TLS: 'IDN' } as const

describe('the countries of Eurasia (made by scripts/world-map.ts)', () => {
  it('are the 93 countries of Europe and Asia together, each once, in the order of their codes', () => {
    const both = new Set<string>([...COUNTRIES, ...ASIA_COUNTRIES].map((c) => c.code))
    expect(both.size).toBe(93)
    expect([...EURASIA_COUNTRY_CODES]).toEqual([...both].sort())
    expect(EURASIA_COUNTRIES.map((c) => c.code)).toEqual([...EURASIA_COUNTRY_CODES])
    expect(byCode.size).toBe(93)
  })

  it('have 256 borders, 171 of them over land, each found from both sides', () => {
    const borders = new Set<string>()
    const overLand = new Set<string>()
    for (const { code, land, sea } of EURASIA_COUNTRIES) {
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
    expect(borders.size).toBe(256)
    expect(overLand.size).toBe(171)
  })

  it('give every country at least two neighbours, except Brunei and Timor-Leste', () => {
    for (const c of EURASIA_COUNTRIES) {
      const only = (ONE_NEIGHBOUR as Partial<Record<EurasiaCountryCode, EurasiaCountryCode>>)[
        c.code
      ]
      if (only) expect(neighboursOf(c), c.code).toEqual([only])
      else expect(neighboursOf(c).length, c.code).toBeGreaterThanOrEqual(2)
    }
  })

  it('are one connected graph: every country can be reached from any other', () => {
    const reached = new Set<EurasiaCountryCode>(['RUS'])
    const queue: EurasiaCountryCode[] = ['RUS']
    for (let code = queue.shift(); code; code = queue.shift()) {
      for (const other of neighboursOf(country(code))) {
        if (!reached.has(other)) {
          reached.add(other)
          queue.push(other)
        }
      }
    }
    expect(reached.size).toBe(93)
  })

  it("have a level from their land by Eurasia's thresholds: 31 easy, 31 medium and 31 hard", () => {
    for (const c of EURASIA_COUNTRIES) expect(c.level, c.code).toBe(levelOf(c.km2, EURASIA_LEVELS))
    const count = (level: string) => EURASIA_COUNTRIES.filter((c) => c.level === level).length
    expect([count('easy'), count('medium'), count('hard')]).toEqual([31, 31, 31])
  })

  it('change the level of eleven countries from their own map, and not Turkey and Cyprus', () => {
    const own = new Map([...COUNTRIES, ...ASIA_COUNTRIES].map((c) => [c.code, c.level]))
    const changed = EURASIA_COUNTRIES.filter((c) => own.get(c.code) !== c.level)
    expect(changed.map((c) => `${c.code} ${own.get(c.code)} to ${c.level}`)).toEqual([
      'ARE easy to medium',
      'GEO easy to medium',
      'HRV medium to easy',
      'ITA hard to medium',
      'JPN medium to hard',
      'LKA easy to medium',
      'LTU medium to easy',
      'LVA medium to easy',
      'MYS medium to hard',
      'POL hard to medium',
      'VNM medium to hard',
    ])
    expect(country('TUR').level).toBe('hard')
    expect(country('CYP').level).toBe('easy')
  })

  it('have Russia whole: one country of all its land, hard, with its neighbours of both maps', () => {
    const russia = country('RUS')
    // 16.9 million km² with Chukotka east of 180° and every island over 5 km²; Europe's is cut at 60° E.
    expect(russia.km2).toBeGreaterThan(16_500_000)
    expect(russia.km2).toBeLessThan(17_500_000)
    expect(russia.level).toBe('hard')
    expect(russia.land).toEqual(
      expect.arrayContaining(['AZE', 'CHN', 'GEO', 'KAZ', 'MNG', 'PRK', 'UKR', 'BLR', 'POL']),
    )
    expect(russia.sea).toContain('JPN')
  })

  it('have the borders between the halves, none made by hand', () => {
    for (const other of ['KAZ', 'CHN', 'MNG', 'PRK', 'GEO', 'AZE'] as const) {
      expect(country('RUS').land, other).toContain(other)
      expect(country(other).land, other).toContain('RUS')
    }
    expect(country('EGY').land).toEqual(expect.arrayContaining(['ISR', 'PSE']))
    expect(country('RUS').sea).toContain('JPN')
  })

  it('follow the decisions of the two maps', () => {
    // The Golan Heights go to Syria, so Israel and Syria border each other over land.
    expect(country('ISR').land).toContain('SYR')
    expect(country('SYR').km2).toBeGreaterThan(186_000)
    expect(country('PSE').land).toEqual(expect.arrayContaining(['ISR', 'JOR']))
    // Northern Cyprus belongs to Cyprus, so Cyprus borders only over sea.
    expect(country('CYP').land).toEqual([])
    expect(country('TWN').sea).toContain('CHN')
    expect(country('SGP').land).toEqual([])
    // The Azores and the overseas France, the Netherlands and Norway are left out: Portugal, France
    // and the Netherlands have as much land as in Europe.
    const europe = new Map(COUNTRIES.map((c) => [c.code, c.km2]))
    for (const code of ['PRT', 'FRA', 'NLD', 'NOR'] as const) {
      expect(
        Math.abs(country(code).km2 - (europe.get(code) ?? 0)) / country(code).km2,
        code,
      ).toBeLessThan(0.001)
    }
  })
})

describe('levelOf in Eurasia', () => {
  it('is easy under 65,000 km², medium up to 320,000 km² and hard above', () => {
    expect(EURASIA_LEVELS).toEqual({ easyBelow: 65_000, hardAbove: 320_000 })
    expect(levelOf(64_999, EURASIA_LEVELS)).toBe('easy')
    expect(levelOf(65_000, EURASIA_LEVELS)).toBe('medium')
    expect(levelOf(320_000, EURASIA_LEVELS)).toBe('medium')
    expect(levelOf(320_001, EURASIA_LEVELS)).toBe('hard')
  })
})
