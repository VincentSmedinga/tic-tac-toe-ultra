import { useId } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import type { CountryCode } from '../../shared/world/rules.ts'
import { OUTSIDE } from '../../shared/world/country.ts'
import { useText } from '../i18n/store.ts'
import { LEVEL_NAMES } from '../play/computer.ts'
import { PATHS } from '../shapes/shapes.ts'
import type { ShapeId } from '../shapes/shapes.ts'
import { countryLabel, countryName } from './countryNames.ts'
import type { MapGeometry } from './geometry.ts'
import { pixelsPerUnit, viewBoxOf } from './mapView.ts'
import type { Size, View } from './mapView.ts'
import { paint } from './paint.ts'
import { SquireDots, SquireLinks } from './SquireMarks.tsx'
import type { Squire } from './squires.ts'
import { START_NAMES } from './startNames.ts'
import type { CountryState } from './view.ts'
import './Advice.css'

/** How big the label of a country is, how wide the stripes are and how far apart, in pixels. */
const LABEL_PX = 12
const STRIPE_PERIOD_PX = 8
const STRIPE_WIDTH_PX = 3.5
const LOCKED_PERIOD_PX = 6

interface WorldMapViewProps {
  geometry: MapGeometry
  view: View
  size: Size
  states: ReadonlyMap<CountryCode, CountryState>
  /** The shapes drawn on the map: each on the country its player began in. */
  homes: readonly Home[]
  chosen: CountryCode | null
  /** Who is whose squire; none when choosing where to begin. */
  squires?: ReadonlyMap<CountryCode, Squire> | undefined
  /** The country the advice names, marked with an outline and a pin; none when there is no advice. */
  advised?: CountryCode | null | undefined
  /** The countries that can be reached with the keyboard, in the order of the tab key. */
  targets: readonly CountryCode[]
  /** What the map is called for a screen reader. */
  name: string
  onSelect: (code: CountryCode | null, how: 'pointer' | 'keyboard') => void
  attachWrapper: (element: HTMLElement | null) => void
}

/** A shape on the country its player began in. */
export interface Home {
  readonly code: CountryCode
  readonly shape: ShapeId
}

/**
 * The map: one mosaic, each country's land in its colour and its sea in a lighter shade of it,
 * borders over land solid and over sea dotted, the land outside the world hatched. It is a picture
 * for a screen reader (`role="img"`, with what is yours and what you can attack) that the keyboard
 * can still use: the countries that can be attacked take the tab key, easiest first. The state of
 * the map is the countries' attributes; the colours are in WorldScreen.css.
 */
export function WorldMapView({
  geometry,
  view,
  size,
  states,
  homes,
  chosen,
  squires,
  advised = null,
  targets,
  name,
  onSelect,
  attachWrapper,
}: WorldMapViewProps) {
  const t = useText()
  const id = useId().replace(/\W/g, '')
  const box = viewBoxOf(view, size, geometry.frame)
  // Map units a pixel is: the stripes, the labels and the halo of a label are as big as a pixel is.
  const unit = 1 / pixelsPerUnit(view, size, geometry.frame)
  const period = STRIPE_PERIOD_PX * unit
  const codes = Object.keys(geometry.land).filter((code) => code !== OUTSIDE)
  const outside = geometry.land[OUTSIDE]
  const outsideSea = geometry.sea[OUTSIDE]
  const locked = codes.filter((code) => {
    const holder = states.get(code)?.holder
    return holder?.kind === 'player' && holder.away
  })

  // Where nobody may begin, because it borders the country of another player: hatched like the land
  // outside the world, but still a place to tap, for the card says why.
  const near = codes.filter((code) => states.get(code)?.near !== undefined)

  const select = (event: MouseEvent<SVGSVGElement>) => {
    const target = event.target instanceof Element ? event.target.closest('[data-code]') : null
    onSelect(target?.getAttribute('data-code') ?? null, 'pointer')
  }
  const key = (event: KeyboardEvent<SVGPathElement>, code: CountryCode) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    onSelect(code, 'keyboard')
  }

  return (
    <div className="world-wrapper" ref={attachWrapper}>
      {/* The SVG is a picture; a click anywhere on it is a tap that chooses a country or none. */}
      <svg
        className="world-map"
        role="img"
        aria-label={name}
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        onClick={select}
      >
        <defs>
          <pattern
            id={`stripes-${id}`}
            patternUnits="userSpaceOnUse"
            width={period}
            height={period}
            patternTransform="rotate(45)"
          >
            <rect width={STRIPE_WIDTH_PX * unit} height={period} className="world-stripe" />
          </pattern>
          <pattern
            id={`hatch-${id}`}
            patternUnits="userSpaceOnUse"
            width={period}
            height={period}
            patternTransform="rotate(-45)"
          >
            <rect width={period} height={period} className="world-hatch-ground" />
            <rect width={1.5 * unit} height={period} className="world-hatch-line" />
          </pattern>
          <pattern
            id={`locked-${id}`}
            patternUnits="userSpaceOnUse"
            width={LOCKED_PERIOD_PX * unit}
            height={LOCKED_PERIOD_PX * unit}
            patternTransform="rotate(-45)"
          >
            <rect
              width={1.5 * unit}
              height={LOCKED_PERIOD_PX * unit}
              className="world-locked-line"
            />
          </pattern>
        </defs>

        {outsideSea && <path className="world-sea" data-outside="" d={outsideSea} />}
        {codes.map((code) => {
          const d = geometry.sea[code]
          return d ? (
            <path
              key={code}
              className="world-sea"
              data-code={code}
              d={d}
              {...paint(states, code)}
            />
          ) : null
        })}
        {outside && (
          <path className="world-land" data-outside="" d={outside.d} fill={`url(#hatch-${id})`} />
        )}
        {codes.map((code) => {
          const land = geometry.land[code]
          return land ? (
            <path
              key={code}
              className="world-land"
              data-code={code}
              d={land.d}
              {...paint(states, code)}
            />
          ) : null
        })}

        {/* The countries of a player who is away: greyed out, with a hatch over their colour. */}
        {locked.map((code) => (
          <path
            key={code}
            className="world-locked"
            data-code={code}
            d={geometry.land[code]?.d}
            fill={`url(#locked-${id})`}
          />
        ))}

        {near.map((code) => (
          <path
            key={code}
            className="world-near"
            data-code={code}
            d={geometry.land[code]?.d}
            fill={`url(#hatch-${id})`}
          />
        ))}

        {squires && (
          <SquireDots id={id} geometry={geometry} unit={unit} states={states} squires={squires} />
        )}

        <path className="world-border-sea" d={geometry.seaBorders} />
        <path className="world-border-land" d={geometry.landBorders} />

        {/* The countries that can be attacked: striped, and the ones the tab key goes to. */}
        {targets.map((code) => {
          const land = geometry.land[code]
          const state = states.get(code)
          if (!land || !state) return null
          const how = t(state.start ? START_NAMES[state.start] : LEVEL_NAMES[state.level])
          const named = `${countryName(t, code)}, ${how}`
          const label = code === advised ? t('world.advice.name', { name: named }) : named
          return (
            <path
              key={code}
              className="world-target"
              data-code={code}
              d={land.d}
              fill={`url(#stripes-${id})`}
              role="button"
              tabIndex={0}
              aria-label={label}
              aria-pressed={chosen === code}
              onKeyDown={(event) => {
                key(event, code)
              }}
            />
          )
        })}

        {chosen && geometry.land[chosen] && (
          <path className="world-chosen" d={geometry.land[chosen].d} />
        )}

        {advised && geometry.land[advised] && (
          <g aria-hidden="true">
            <path className="world-advice-halo" d={geometry.land[advised].d} />
            <path className="world-advice-line" d={geometry.land[advised].d} />
          </g>
        )}

        {homes.map(({ code, shape }) => {
          const spot = geometry.land[code]?.label
          if (!spot) return null
          // The shape in the page's colour, so that it shows on its own colour, as big as a button.
          return (
            <g
              key={code}
              className="world-home"
              aria-hidden="true"
              transform={`translate(${spot.x - 14 * unit} ${spot.y - 14 * unit}) scale(${(28 * unit) / 64})`}
            >
              {PATHS[shape].map((d) => (
                <path key={d} d={d} />
              ))}
            </g>
          )
        })}

        <g
          className="world-labels"
          aria-hidden="true"
          fontSize={LABEL_PX * unit}
          strokeWidth={3 * unit}
        >
          {codes.map((code) => {
            const land = geometry.land[code]
            if (!land) return null
            const text = countryLabel(t, code)
            // Only where the country has room for its label at this zoom.
            if (land.label.room < text.length * LABEL_PX * 0.6 * unit) return null
            return (
              <text
                key={code}
                x={land.label.x}
                y={land.label.y}
                textAnchor="middle"
                dominantBaseline="central"
              >
                {text}
              </text>
            )
          })}
        </g>

        {advised && geometry.land[advised] && (
          <AdvicePin
            spot={geometry.land[advised].label}
            unit={unit}
            text={t('world.advice.label')}
          />
        )}

        {squires && (
          <SquireLinks geometry={geometry} unit={unit} squires={squires} chosen={chosen} />
        )}
      </svg>
    </div>
  )
}

/**
 * The pin on the advised country: the word, a small flag and a point down at the middle of the
 * country, just above its name. Drawn in screen pixels, so it is made again from the zoom.
 */
function AdvicePin({
  spot,
  unit,
  text,
}: {
  spot: { x: number; y: number }
  unit: number
  text: string
}) {
  const width = 38 + text.length * 7.5
  return (
    <g
      className="world-advice-pin"
      aria-hidden="true"
      transform={`translate(${spot.x} ${spot.y - 15 * unit}) scale(${unit})`}
    >
      <rect x={-width / 2} y={-24} width={width} height={24} rx={12} />
      <path
        className="world-advice-flag"
        d={`M${-width / 2 + 11} -18v12M${-width / 2 + 11} -18l10 3.5l-10 3.5z`}
      />
      <text x={-width / 2 + 28} y={-12} fontSize={12.5} dominantBaseline="central">
        {text}
      </text>
      <path className="world-advice-tip" d="M-6 0l6 9l6 -9z" />
    </g>
  )
}
