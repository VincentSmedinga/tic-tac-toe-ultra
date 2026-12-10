import { OUTSIDE } from '../../shared/world/country.ts'
import type { CountryCode } from '../../shared/world/rules.ts'
import type { ShapeId } from '../shapes/shapes.ts'
import type { MapGeometry } from './geometry.ts'
import type { CountryState } from './view.ts'
import { paint } from './paint.ts'
import './WorldScreen.css'
import './WorldMini.css'

interface WorldMiniProps {
  geometry: MapGeometry
  states: ReadonlyMap<CountryCode, CountryState>
  /** Your shape: your countries have its colour, as on the world screen. None for a map nobody plays. */
  shape?: ShapeId
}

/**
 * The whole map, small and without interaction: who holds what, in the colours of the world screen
 * (`WorldMapView`). It is a picture next to words that say the same, so a screen reader skips it.
 */
export function WorldMini({ geometry, states, shape }: WorldMiniProps) {
  const { frame } = geometry
  const codes = Object.keys(geometry.land).filter((code) => code !== OUTSIDE)
  const outside = geometry.land[OUTSIDE]
  const outsideSea = geometry.sea[OUTSIDE]
  return (
    <svg
      className="world-mini"
      viewBox={`${frame.x} ${frame.y} ${frame.w} ${frame.h}`}
      aria-hidden="true"
      focusable="false"
      {...(shape ? { style: { ['--own' as string]: `var(--shape-${shape})` } } : {})}
    >
      {outsideSea && <path className="world-sea" data-outside="" d={outsideSea} />}
      {codes.map((code) => {
        const d = geometry.sea[code]
        return d ? <path key={code} className="world-sea" d={d} {...paint(states, code)} /> : null
      })}
      {outside && <path className="world-land world-mini-outside" data-outside="" d={outside.d} />}
      {codes.map((code) => {
        const land = geometry.land[code]
        return land ? (
          <path key={code} className="world-land" d={land.d} {...paint(states, code)} />
        ) : null
      })}
      <path className="world-border-land" d={geometry.landBorders} />
    </svg>
  )
}
