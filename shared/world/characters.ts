import type { BotCharacter } from '../game/index.ts'

/**
 * How each country of the world plays when a bot defends it: a fixed table the family fills in
 * (docs/plan.md, World). The countries are ISO 3166 alpha-3 codes, with `KOS` for Kosovo, as in the
 * map. A country a bot country has taken plays with the character of that bot country.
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
  ],
  // Verdediger
  defender: [
    'DZA', // Algeria
    'BLR', // Belarus
    'BIH', // Bosnia and Herzegovina
    'BGR', // Bulgaria
    'EGY', // Egypt
    'FIN', // Finland
    'ISL', // Iceland
    'LUX', // Luxembourg
    'MLT', // Malta
    'MDA', // Moldova
    'NLD', // Netherlands
    'SVN', // Slovenia
    'CHE', // Switzerland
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
  ],
}

/** The character of every country of the world, by its code. */
export const CHARACTERS: Readonly<Record<string, BotCharacter>> = Object.fromEntries(
  Object.entries(COUNTRIES_BY_CHARACTER).flatMap(([character, codes]) =>
    codes.map((code) => [code, character as BotCharacter]),
  ),
)
