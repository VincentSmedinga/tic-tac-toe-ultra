import type { CSSProperties } from 'react'
import type { CountryCode } from '../../shared/world/rules.ts'
import type { CountryState } from './view.ts'

/** The attributes the stylesheet paints a country with. */
export interface Paint {
  'data-holder'?: string
  'data-level'?: string
  'data-away'?: string
  style?: CSSProperties
}

export function paint(states: ReadonlyMap<CountryCode, CountryState>, code: CountryCode): Paint {
  const state = states.get(code)
  if (!state) return {}
  const { holder } = state
  if (holder.kind === 'me') return { 'data-holder': 'me' }
  if (holder.kind === 'player') {
    return {
      'data-holder': 'player',
      ...(holder.away ? { 'data-away': '' } : {}),
      // Away: the stylesheet mixes the colour into grey, so it goes in a name of its own.
      style: { [holder.away ? '--shape-colour' : '--fill']: `var(--shape-${holder.shape})` },
    }
  }
  // While you choose where to begin, the three colours say how hard the start is. Otherwise a bot
  // country that has been taken by another one plays, and is drawn, as the one that took it.
  const level = state.start ?? states.get(holder.country)?.level ?? state.level
  return { 'data-holder': 'bot', 'data-level': level }
}
