import { describe, expect, it } from 'vitest'
import { COUNTRY_CODES } from '../../shared/world/countries.ts'
import { LANGUAGES } from '../i18n/language.ts'
import { textFor } from '../i18n/store.ts'
import { countryLabel, countryName } from './countryNames.ts'

describe.each(LANGUAGES)('the names of the countries in $name', ({ id }) => {
  const t = textFor(id)

  it('has a name for each of the 47 countries, and no two are the same', () => {
    const names = COUNTRY_CODES.map((code) => countryName(t, code))
    expect(names.every((name) => name !== '' && !name.startsWith('world.'))).toBe(true)
    expect(new Set(names).size).toBe(COUNTRY_CODES.length)
  })

  it('has a label that is no longer than the name', () => {
    for (const code of COUNTRY_CODES) {
      expect(countryLabel(t, code).length, code).toBeLessThanOrEqual(countryName(t, code).length)
    }
  })
})

describe('the labels in Dutch', () => {
  const t = textFor('nl')

  it('are short where the name is long', () => {
    expect(countryLabel(t, 'GBR')).toBe('VK')
    expect(countryLabel(t, 'BIH')).toBe('Bosnië')
    expect(countryLabel(t, 'MKD')).toBe('N.-Macedonië')
    expect(countryLabel(t, 'NLD')).toBe('Nederland')
  })

  it('have the full name in the card', () => {
    expect(countryName(t, 'BIH')).toBe('Bosnië en Herzegovina')
    expect(countryName(t, 'GBR')).toBe('Verenigd Koninkrijk')
  })
})
