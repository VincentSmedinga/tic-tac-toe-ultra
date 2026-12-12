import { useText } from '../i18n/store.ts'
import type { CountryCode } from '../../shared/world/rules.ts'
import type { MapGeometry } from './geometry.ts'
import { paint } from './paint.ts'
import type { Squire } from './squires.ts'
import type { CountryState } from './view.ts'
import './Squires.css'

/** How far apart the dots are and how big, in pixels. */
const DOT_PERIOD_PX = 8
const DOT_RADIUS_PX = 1.7
/** The pill on the line to the leader. */
const PILL_TEXT_PX = 13
const PILL_HEIGHT_PX = 22
const END_PX = 4
/** How clear of an end of its line the pill stays, in pixels. */
const PILL_CLEAR_PX = 8
/**
 * How far the curve's control point stands off the straight line: a share of its length, and at
 * least so many pixels, so that the pill in the middle stands clear of two neighbours.
 */
const BOW = 0.25
const MIN_BOW_PX = 76

/** What the dots lie on, which says their colour: a player's colour, a level's grey, or greyed out. */
const TONES = ['own', 'easy', 'medium', 'hard', 'away'] as const
type Tone = (typeof TONES)[number]

function toneOf(states: ReadonlyMap<CountryCode, CountryState>, code: CountryCode): Tone {
  const painted = paint(states, code)
  if (painted['data-away'] !== undefined) return 'away'
  const level = painted['data-level']
  return level === 'easy' || level === 'medium' || level === 'hard' ? level : 'own'
}

interface DotsProps {
  /** Makes the ids of the patterns one map's own. */
  id: string
  geometry: MapGeometry
  /** Map units a pixel is. */
  unit: number
  states: ReadonlyMap<CountryCode, CountryState>
  squires: ReadonlyMap<CountryCode, Squire>
}

/** The dots over every squire's land, so that it is told apart without colour. */
export function SquireDots({ id, geometry, unit, states, squires }: DotsProps) {
  if (squires.size === 0) return null
  const period = DOT_PERIOD_PX * unit
  return (
    <>
      <defs>
        {TONES.map((tone) => (
          <pattern
            key={tone}
            id={`dots-${tone}-${id}`}
            patternUnits="userSpaceOnUse"
            width={period}
            height={period}
          >
            <circle
              cx={period / 2}
              cy={period / 2}
              r={DOT_RADIUS_PX * unit}
              className="world-dot"
              data-tone={tone}
            />
          </pattern>
        ))}
      </defs>
      {[...squires.keys()].map((code) => {
        const land = geometry.land[code]
        return land ? (
          <path
            key={code}
            className="world-squire"
            data-code={code}
            d={land.d}
            fill={`url(#dots-${toneOf(states, code)}-${id})`}
          />
        ) : null
      })}
    </>
  )
}

interface LinksProps {
  geometry: MapGeometry
  unit: number
  squires: ReadonlyMap<CountryCode, Squire>
  chosen: CountryCode | null
}

/**
 * With a squire or a leader chosen, a dashed line from each such squire to its leader's country, and
 * one pill that says what they are, on the longest line: more would lie on each other. The lines do
 * not move. The words are on the card, in Lijst and in the map's name, so a screen reader skips it.
 */
export function SquireLinks({ geometry, unit, squires, chosen }: LinksProps) {
  const t = useText()
  if (chosen === null) return null
  const word = t('world.battle.squire')
  const width = (word.length * PILL_TEXT_PX * 0.55 + 18) * unit
  const links = [...squires.values()].flatMap(({ code, home }) => {
    if (home === null || home === code || (code !== chosen && home !== chosen)) return []
    const from = geometry.land[code]?.label
    const to = geometry.land[home]?.label
    return from && to ? [{ code, from, to }] : []
  })
  if (links.length === 0) return null
  const lengthOf = ({ from, to }: (typeof links)[number]) =>
    Math.hypot(to.x - from.x, to.y - from.y)
  const longest = links.reduce((best, link) => (lengthOf(link) > lengthOf(best) ? link : best))
  return (
    <g className="world-squire-links" aria-hidden="true">
      {links.map(({ code, from, to }) => {
        // A curve that arches upwards, and the middle of it.
        const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
        const off = Math.max(length * BOW, MIN_BOW_PX * unit) * (to.x < from.x ? -1 : 1)
        const bend = {
          x: (from.x + to.x) / 2 + ((to.y - from.y) / length) * off,
          y: (from.y + to.y) / 2 - ((to.x - from.x) / length) * off,
        }
        const middle = {
          x: (from.x + 2 * bend.x + to.x) / 4,
          y: (from.y + 2 * bend.y + to.y) / 4,
        }
        // Between small neighbours the pill would cover an end: then it goes above both.
        const covers = [from, to].some(
          (end) =>
            Math.abs(end.x - middle.x) < width / 2 + PILL_CLEAR_PX * unit &&
            Math.abs(end.y - middle.y) < (PILL_HEIGHT_PX / 2 + PILL_CLEAR_PX) * unit,
        )
        const pillY = covers
          ? Math.min(from.y, to.y) - (PILL_HEIGHT_PX / 2 + PILL_CLEAR_PX) * unit
          : middle.y
        const d = `M${from.x} ${from.y}Q${bend.x} ${bend.y} ${to.x} ${to.y}`
        return (
          <g key={code} data-code={code}>
            <path className="world-squire-halo" d={d} />
            <path className="world-squire-line" d={d} />
            <circle className="world-squire-end" cx={from.x} cy={from.y} r={END_PX * unit} />
            <circle className="world-squire-end" cx={to.x} cy={to.y} r={END_PX * unit} />
            {code === longest.code && (
              <g className="world-squire-pill">
                <rect
                  x={middle.x - width / 2}
                  y={pillY - (PILL_HEIGHT_PX / 2) * unit}
                  width={width}
                  height={PILL_HEIGHT_PX * unit}
                  rx={(PILL_HEIGHT_PX / 2) * unit}
                />
                <text
                  x={middle.x}
                  y={pillY}
                  fontSize={PILL_TEXT_PX * unit}
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {word}
                </text>
              </g>
            )}
          </g>
        )
      })}
    </g>
  )
}
