import { useState } from 'react'
import type { CountryCode } from '../../shared/world/rules.ts'

/** How naming a country a squire goes: asked, not done (try again), or done. */
export type Naming = 'busy' | 'failed' | 'done'

interface State {
  readonly of: number
  readonly countries: ReadonlyMap<CountryCode, Naming>
}

const NONE: ReadonlyMap<CountryCode, Naming> = new Map()

/**
 * The namings of squires that are going on or ended, by country. `send` asks the world and says
 * whether it did it. `battles` is how many battles the world has played: what a naming came to is
 * forgotten after the next one, since the country may have changed hands.
 */
export function useNaming(
  send: (country: CountryCode) => Promise<boolean>,
  battles: number,
): readonly [ReadonlyMap<CountryCode, Naming>, (country: CountryCode) => void] {
  const [state, setState] = useState<State>({ of: battles, countries: NONE })
  const current = state.of === battles ? state.countries : NONE

  const set = (country: CountryCode, naming: Naming) => {
    setState((was) => {
      if (was.of > battles) return was
      const countries = new Map(was.of === battles ? was.countries : NONE)
      return { of: battles, countries: countries.set(country, naming) }
    })
  }

  const name = (country: CountryCode) => {
    // A second tap while the world is still answering asks for nothing more.
    if (current.get(country) === 'busy') return
    set(country, 'busy')
    void send(country).then((done) => {
      set(country, done ? 'done' : 'failed')
    })
  }

  return [current, name]
}
