import { useId, useLayoutEffect, useRef } from 'react'
import type { ArrivalPlan } from '../motion/arrival.ts'
import { playArrival } from '../motion/play.ts'
import type { MotionMode } from '../motion/play.ts'
import { useShapeNames } from './names.ts'
import { PATHS } from './shapes.ts'
import type { ShapeId } from './shapes.ts'

interface ShapeIconProps {
  shape: ShapeId
  /** Width and height: a number of pixels, or a CSS length such as `100%`. */
  size?: number | string
  /** The text next to it already says what it is, so screen readers skip it. */
  decorative?: boolean
  /**
   * The shape has just been placed: it is written on the field the way the plan says (or faded in).
   * Taking the prop away, or replacing it, stops the animation at once and leaves the whole shape.
   */
  arrival?: { plan: ArrivalPlan; mode: MotionMode }
  /**
   * The mark of a side's helper (a schildknaap): the side's own shape, smaller and dotted, so it
   * is told apart without a colour of its own (docs/architecture/board.md, A helper's marks).
   */
  helper?: boolean
  /** A pawn that was just removed: dashed, in the shape's own colour. */
  ghost?: boolean
}

/** How much of its room a helper's mark takes, and the dots it is drawn through (viewBox units). */
export const HELPER_SCALE = 0.84
const DOT_PITCH = 5.5
const DOT_RADIUS = 2.4

/** A shape in its own colour (the `--shape-*` tokens), named for screen readers. */
export function ShapeIcon({
  shape,
  size = 64,
  decorative = false,
  arrival,
  helper = false,
  ghost = false,
}: ShapeIconProps) {
  const name = useShapeNames().name(shape)
  const svg = useRef<SVGSVGElement>(null)
  const maskId = useId()
  const plan = arrival?.plan
  const mode = arrival?.mode

  // Before the first paint, so that the whole shape is never seen for a moment before it is written.
  useLayoutEffect(() => {
    if (!svg.current || !plan || !mode) return
    return playArrival(svg.current, plan, mode)
  }, [plan, mode])

  return (
    <svg
      ref={svg}
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': name })}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      strokeWidth={ghost ? 5 : 6.5}
      // In the units of the picture, which a `pathLength` would replace: a ghost's paths have none.
      strokeDasharray={ghost ? '3 8' : undefined}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ stroke: `var(--shape-${shape})` }}
      data-arrival={plan?.variant}
      data-helper={helper || undefined}
      data-ghost={ghost || undefined}
    >
      {helper ? (
        <>
          {/* Dots, in the units of the picture whatever the size of the mark: the shape shows
              through them. The strokes are still the shape's own, so they are written in as any. */}
          <defs>
            <pattern
              id={`${maskId}-dots`}
              width={DOT_PITCH}
              height={DOT_PITCH}
              patternUnits="userSpaceOnUse"
            >
              <circle
                cx={DOT_PITCH / 2}
                cy={DOT_PITCH / 2}
                r={DOT_RADIUS}
                fill="white"
                stroke="none"
              />
            </pattern>
            <mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} width={64} height={64}>
              <rect width={64} height={64} fill={`url(#${maskId}-dots)`} stroke="none" />
            </mask>
          </defs>
          <g mask={`url(#${maskId})`}>
            <g
              transform={`translate(${(32 * (1 - HELPER_SCALE)).toString()} ${(32 * (1 - HELPER_SCALE)).toString()}) scale(${HELPER_SCALE.toString()})`}
            >
              {PATHS[shape].map((d) => (
                <path key={d} d={d} pathLength={1} />
              ))}
            </g>
          </g>
        </>
      ) : (
        PATHS[shape].map((d) => <path key={d} d={d} pathLength={ghost ? undefined : 1} />)
      )}
    </svg>
  )
}
