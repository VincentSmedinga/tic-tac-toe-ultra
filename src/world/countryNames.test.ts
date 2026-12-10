import { describe, expect, it } from 'vitest'
import { ASIA_COUNTRY_CODES } from '../../shared/world/asia-countries.ts'
import { COUNTRY_CODES } from '../../shared/world/countries.ts'
import { SHORT_LABELS } from '../i18n/countries.ts'
import { LANGUAGES } from '../i18n/language.ts'
import { textFor } from '../i18n/store.ts'
import { countryLabel, countryName } from './countryNames.ts'

/** Every country of both maps, once: Turkey and Cyprus are on both. */
const ALL = [...new Set<string>([...COUNTRY_CODES, ...ASIA_COUNTRY_CODES])]

describe.each(LANGUAGES)('the names of the countries in $name', ({ id }) => {
  const t = textFor(id)

  it('has a name for each of the 93 countries of both maps, and no two are the same', () => {
    expect(ALL).toHaveLength(93)
    const names = ALL.map((code) => countryName(t, code))
    expect(names.filter((name) => name === '' || name.startsWith('world.'))).toEqual([])
    expect(new Set(names).size).toBe(ALL.length)
  })

  it('has a label that is no longer than the name', () => {
    for (const code of ALL) {
      expect(countryLabel(t, code).length, code).toBeLessThanOrEqual(countryName(t, code).length)
    }
  })

  it('has short labels only for countries of the maps', () => {
    expect(SHORT_LABELS.filter((code) => !ALL.includes(code))).toEqual([])
  })
})

describe('the labels in Dutch', () => {
  const t = textFor('nl')

  it('are short where the name is long', () => {
    expect(countryLabel(t, 'GBR')).toBe('VK')
    expect(countryLabel(t, 'BIH')).toBe('Bosnië')
    expect(countryLabel(t, 'MKD')).toBe('N.-Macedonië')
    expect(countryLabel(t, 'NLD')).toBe('Nederland')
    expect(countryLabel(t, 'ARE')).toBe('VAE')
    expect(countryLabel(t, 'SAU')).toBe('Saoedi-Ar.')
    expect(countryLabel(t, 'PRK')).toBe('N.-Korea')
    expect(countryLabel(t, 'KOR')).toBe('Z.-Korea')
    expect(countryLabel(t, 'JPN')).toBe('Japan')
  })

  it('have the full name in the card', () => {
    expect(countryName(t, 'BIH')).toBe('Bosnië en Herzegovina')
    expect(countryName(t, 'GBR')).toBe('Verenigd Koninkrijk')
    expect(countryName(t, 'ARE')).toBe('Verenigde Arabische Emiraten')
    expect(countryName(t, 'TLS')).toBe('Oost-Timor')
  })

  it('name a code of no map by its code', () => {
    expect(countryName(t, 'XYZ')).toBe('XYZ')
  })
})
