import { ASIA_COUNTRY_CODES } from '../../shared/world/asia-countries.ts'
import type { AsiaCountryCode } from '../../shared/world/asia-countries.ts'
import { COUNTRY_CODES } from '../../shared/world/countries.ts'
import type { CountryCode as EuropeCountryCode } from '../../shared/world/countries.ts'
import type { CountryCode } from '../../shared/world/rules.ts'
import { SHORT_LABELS } from '../i18n/countries.ts'
import type { Text } from '../i18n/types.ts'

/** A country of either map, which has a name in every dictionary. */
type Named = EuropeCountryCode | AsiaCountryCode

type ShortCode = (typeof SHORT_LABELS)[number]

const NAMED: ReadonlySet<string> = new Set([...COUNTRY_CODES, ...ASIA_COUNTRY_CODES])

function isNamed(code: string): code is Named {
  return NAMED.has(code)
}

function hasShortLabel(code: string): code is ShortCode {
  return (SHORT_LABELS as readonly string[]).includes(code)
}

/** The full name of a country in the language of the page: "Bosnië en Herzegovina". */
export function countryName(t: Text, code: CountryCode): string {
  return isNamed(code) ? t(`world.country.${code}`) : code
}

/** What the map writes on a country: a short label where the name is long ("VK"), else the name. */
export function countryLabel(t: Text, code: CountryCode): string {
  return hasShortLabel(code) ? t(`world.short.${code}`) : countryName(t, code)
}
