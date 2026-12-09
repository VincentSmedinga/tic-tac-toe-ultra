import { SHORT_LABELS } from '../i18n/countries.ts'
import type { Text } from '../i18n/types.ts'
import type { CountryCode } from '../../shared/world/rules.ts'

type ShortCode = (typeof SHORT_LABELS)[number]

function hasShortLabel(code: string): code is ShortCode {
  return (SHORT_LABELS as readonly string[]).includes(code)
}

/** The full name of a country in the language of the page: "Bosnië en Herzegovina". */
export function countryName(t: Text, code: CountryCode): string {
  switch (code) {
    case 'ALB':
      return t('world.country.ALB')
    case 'AUT':
      return t('world.country.AUT')
    case 'BEL':
      return t('world.country.BEL')
    case 'BGR':
      return t('world.country.BGR')
    case 'BIH':
      return t('world.country.BIH')
    case 'BLR':
      return t('world.country.BLR')
    case 'CHE':
      return t('world.country.CHE')
    case 'CYP':
      return t('world.country.CYP')
    case 'CZE':
      return t('world.country.CZE')
    case 'DEU':
      return t('world.country.DEU')
    case 'DNK':
      return t('world.country.DNK')
    case 'DZA':
      return t('world.country.DZA')
    case 'EGY':
      return t('world.country.EGY')
    case 'ESP':
      return t('world.country.ESP')
    case 'EST':
      return t('world.country.EST')
    case 'FIN':
      return t('world.country.FIN')
    case 'FRA':
      return t('world.country.FRA')
    case 'GBR':
      return t('world.country.GBR')
    case 'GRC':
      return t('world.country.GRC')
    case 'HRV':
      return t('world.country.HRV')
    case 'HUN':
      return t('world.country.HUN')
    case 'IRL':
      return t('world.country.IRL')
    case 'ISL':
      return t('world.country.ISL')
    case 'ITA':
      return t('world.country.ITA')
    case 'KOS':
      return t('world.country.KOS')
    case 'LBY':
      return t('world.country.LBY')
    case 'LTU':
      return t('world.country.LTU')
    case 'LUX':
      return t('world.country.LUX')
    case 'LVA':
      return t('world.country.LVA')
    case 'MAR':
      return t('world.country.MAR')
    case 'MDA':
      return t('world.country.MDA')
    case 'MKD':
      return t('world.country.MKD')
    case 'MLT':
      return t('world.country.MLT')
    case 'MNE':
      return t('world.country.MNE')
    case 'NLD':
      return t('world.country.NLD')
    case 'NOR':
      return t('world.country.NOR')
    case 'POL':
      return t('world.country.POL')
    case 'PRT':
      return t('world.country.PRT')
    case 'ROU':
      return t('world.country.ROU')
    case 'RUS':
      return t('world.country.RUS')
    case 'SRB':
      return t('world.country.SRB')
    case 'SVK':
      return t('world.country.SVK')
    case 'SVN':
      return t('world.country.SVN')
    case 'SWE':
      return t('world.country.SWE')
    case 'TUN':
      return t('world.country.TUN')
    case 'TUR':
      return t('world.country.TUR')
    case 'UKR':
      return t('world.country.UKR')
    default:
      return code
  }
}

/** What the map writes on a country: a short label where the name is long ("VK"), else the name. */
export function countryLabel(t: Text, code: CountryCode): string {
  if (!hasShortLabel(code)) return countryName(t, code)
  switch (code) {
    case 'GBR':
      return t('world.short.GBR')
    case 'BIH':
      return t('world.short.BIH')
    case 'MKD':
      return t('world.short.MKD')
  }
}
