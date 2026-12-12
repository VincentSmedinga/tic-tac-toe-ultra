import { useMemo, useState } from 'react'
import type { CountryCode, World, WorldMap } from '../../shared/world/rules.ts'
import { squiresByStrength } from './squireChoice.ts'

/**
 * The squire you take along from the card of a chosen country: your strongest, until you choose
 * another or nobody. The choice is for that one card: it is forgotten when another country is
 * chosen or the card is put away (issue #200).
 */
export function useSquireChoice(
  world: World | null,
  map: WorldMap,
  me: string,
  chosen: CountryCode | null,
) {
  const [choice, setChoice] = useState<{
    target: CountryCode
    helper: CountryCode | null
  } | null>(null)
  if (choice !== null && choice.target !== chosen) setChoice(null)
  const squires = useMemo(() => (world ? squiresByStrength(world, map, me) : []), [world, map, me])

  /** Who goes with you against this country: nobody against a player's. */
  const helperFor = (code: CountryCode): CountryCode | null => {
    if (world?.owners[code]?.kind !== 'bot') return null
    // A choice that is no squire any more gives way to the strongest, which the row then shows.
    if (choice?.target === code && (choice.helper === null || squires.includes(choice.helper))) {
      return choice.helper
    }
    return squires[0] ?? null
  }

  return {
    /** Your squires, the strongest first. */
    squires,
    helperFor,
    choose: (target: CountryCode, helper: CountryCode | null) => {
      setChoice({ target, helper })
    },
  }
}
