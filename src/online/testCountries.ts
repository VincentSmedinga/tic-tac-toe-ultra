import { WORLD_MAPS } from '../../shared/world/maps.ts'
import type { MapId } from '../../shared/world/maps.ts'
import type { CountryCode } from '../../shared/world/rules.ts'

/**
 * Countries that between them are or border every country of a map, found greedily: with players
 * in all of them, a seat without a country has none left that it may choose (issue #258). More
 * players than a room has seats, which only a test or a story needs to show that message.
 */
export function dominatingCountries(id: MapId = 'europe'): CountryCode[] {
  const map = WORLD_MAPS[id]
  const near = (code: CountryCode) => {
    const country = map.find((each) => each.code === code)
    return [code, ...(country ? [...country.land, ...country.sea] : [])]
  }
  const left = new Set(map.map(({ code }) => code))
  const picked: CountryCode[] = []
  while (left.size > 0) {
    const best = map
      .map(({ code }) => code)
      .reduce((a, b) =>
        near(b).filter((code) => left.has(code)).length >
        near(a).filter((code) => left.has(code)).length
          ? b
          : a,
      )
    picked.push(best)
    for (const code of near(best)) left.delete(code)
  }
  return picked
}
