import type { BotCharacter } from '../game/index.ts'
import type { Country } from './country.ts'
import type { WorldMap } from './rules.ts'

/**
 * How each country of every map plays when a bot defends it: a fixed table the family fills in
 * (docs/plan.md, World), one table by code for all maps, so Turkey and Cyprus play the same in
 * Europe and Asia. The countries are ISO 3166 alpha-3 codes, with `KOS` for Kosovo, as in the maps.
 * A country a bot country has taken plays with the character of that bot country.
 */
export const COUNTRIES_BY_CHARACTER: Readonly<Record<BotCharacter, readonly string[]>> = {
  // Gewoon
  balanced: [
    'AUT', // Austria
    'BEL', // Belgium
    'CZE', // Czechia
    'EST', // Estonia
    'HUN', // Hungary
    'KOS', // Kosovo
    'LVA', // Latvia
    'LBY', // Libya
    'LTU', // Lithuania
    'MKD', // North Macedonia
    'NOR', // Norway
    'ROU', // Romania
    'RUS', // Russia
    'SVK', // Slovakia
    'TUN', // Tunisia
    'UKR', // Ukraine
    // Asia
    'AFG', // Afghanistan
    'IRQ', // Iraq
    'ISR', // Israel
    'KAZ', // Kazakhstan
    'KGZ', // Kyrgyzstan
    'LAO', // Laos
    'PRK', // North Korea
    'PSE', // Palestine
    'KOR', // South Korea
    'SYR', // Syria
    'TJK', // Tajikistan
    'TKM', // Turkmenistan
    'UZB', // Uzbekistan
    'YEM', // Yemen
  ],
  // Verdediger
  defender: [
    'DZA', // Algeria
    'BLR', // Belarus
    'BIH', // Bosnia and Herzegovina
    'BGR', // Bulgaria
    'FIN', // Finland
    'ISL', // Iceland
    'LUX', // Luxembourg
    'MLT', // Malta
    'MDA', // Moldova
    'SVN', // Slovenia
    'CHE', // Switzerland
    // Asia
    'BHR', // Bahrain
    'BTN', // Bhutan
    'BRN', // Brunei
    'KHM', // Cambodia
    'KWT', // Kuwait
    'LBN', // Lebanon
    'MNG', // Mongolia
    'NPL', // Nepal
    'QAT', // Qatar
    'SGP', // Singapore
    'LKA', // Sri Lanka
    'TLS', // Timor-Leste
  ],
  // Aanvaller
  attacker: [
    'ALB', // Albania
    'CYP', // Cyprus
    'DNK', // Denmark
    'HRV', // Croatia
    'DEU', // Germany
    'MAR', // Morocco
    'POL', // Poland
    'PRT', // Portugal
    'SWE', // Sweden
    'GBR', // United Kingdom
    // Asia
    'BGD', // Bangladesh
    'IND', // India
    'IDN', // Indonesia
    'IRN', // Iran
    'JPN', // Japan
    'JOR', // Jordan
    'OMN', // Oman
    'PAK', // Pakistan
    'SAU', // Saudi Arabia
    'ARE', // United Arab Emirates
  ],
  // Wildebras
  wild: [
    'FRA', // France
    'GRC', // Greece
    'IRL', // Ireland
    'ITA', // Italy
    'MNE', // Montenegro
    'SRB', // Serbia
    'ESP', // Spain
    'TUR', // Turkey
    // Asia
    'ARM', // Armenia
    'AZE', // Azerbaijan
    'GEO', // Georgia
    'MYS', // Malaysia
    'MMR', // Myanmar
    'PHL', // Philippines
    'TWN', // Taiwan
    'THA', // Thailand
    'VNM', // Vietnam
  ],
  // Bouwer
  builder: [
    'EGY', // Egypt
    'NLD', // Netherlands
    // Asia
    'CHN', // China
  ],
}

/** The character of every country of every map, by its code. */
export const CHARACTERS: Readonly<Record<string, BotCharacter>> = Object.fromEntries(
  Object.entries(COUNTRIES_BY_CHARACTER).flatMap(([character, codes]) =>
    codes.map((code) => [code, character as BotCharacter]),
  ),
)

/** A map's countries with the character of each, as the rules take them (`WorldMap`). */
export function withCharacters(countries: readonly Country<string>[]): WorldMap {
  return countries.map(({ code, level, land, sea }) => {
    const character = CHARACTERS[code]
    if (character === undefined) throw new Error(`${code} has no character in characters.ts`)
    return { code, level, character, land, sea }
  })
}
