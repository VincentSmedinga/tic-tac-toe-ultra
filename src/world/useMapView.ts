import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import type { Motion } from '../motion/preference.ts'
import {
  DEFAULT_SIZE,
  MAX_ZOOM,
  TAP_SLOP,
  clampView,
  cssTransform,
  distance,
  panBy,
  pinch,
  transformBetween,
  wheelFactor,
  wholeMap,
  zoomAround,
} from './mapView.ts'
import type { Box, Point, Size, View } from './mapView.ts'

/** How long the + and − buttons animate the map. */
export const ZOOM_MS = 200

/** How long the wheel is quiet before the view moves into the `viewBox`. */
const WHEEL_SETTLE_MS = 150

export interface MapView {
  /** The view that is drawn in the `viewBox`: what the last gesture ended with. */
  view: View
  /** The size of the surface, in pixels. */
  size: Size
  /** Whether the map has been opened on the view `opening` gave. */
  opened: boolean
  /** The `ref` of the surface that takes the pointers and measures the map. */
  attachSurface: (element: HTMLElement | null) => void
  /** The `ref` of the element that is transformed while a gesture goes on, and that holds the SVG. */
  attachWrapper: (element: HTMLElement | null) => void
  /** Put on the surface: a click that ended a drag is not a tap on whatever lay under it. */
  onClickCapture: (event: ReactMouseEvent) => void
  /** Zooms by a factor around the middle of the surface, animated unless the motion is off. */
  zoomBy: (factor: number) => void
  /** Goes to a view, animated unless the motion is off. */
  goTo: (view: View, animate?: boolean) => void
}

/**
 * Pan and zoom of the map, with no library: Pointer Events (one finger or the mouse drags, two
 * fingers pinch), the wheel and a trackpad's pinch (`wheel` with `ctrlKey`), and the buttons.
 * While a gesture goes on only a CSS transform of the wrapper changes; when it ends the view moves
 * into the SVG's `viewBox` and the transform is reset in the same frame, so the map is sharp again
 * (Safari on iOS draws a transformed SVG as a bitmap) and the borders keep their width.
 * `touch-action: none` on the surface is in the CSS; Safari's own pinch of the page
 * (`gesturestart`, `gesturechange`) is stopped on the surface. See docs/architecture/world.md.
 */
export function useMapView(
  frame: Box,
  motion: Motion,
  /** The view to open on, once the surface is measured; null while it isn't known yet. */
  opening: ((size: Size) => View) | null = null,
  /** How far the map can be zoomed in: the map's own maximum. */
  maxZoom = MAX_ZOOM,
): MapView {
  const [surface, setSurface] = useState<HTMLElement | null>(null)
  const [size, setSize] = useState<Size>(DEFAULT_SIZE)
  const [measured, setMeasured] = useState(false)
  const [opened, setOpened] = useState(false)
  const [wrapperElement, setWrapperElement] = useState<HTMLElement | null>(null)
  const [committedRaw, setCommittedRaw] = useState<View>(() => wholeMap(frame))
  // The window changes size while a view is shown: the same view in the new size, in range.
  const committed = useMemo(
    () => clampView(committedRaw, size, frame, maxZoom),
    [committedRaw, size, frame, maxZoom],
  )

  // Opens on the view the screen asked for as soon as it can, before anything is drawn, so that the
  // whole map is never seen for a moment first (a state changed while rendering, as React allows).
  if (!opened && opening && measured) {
    setOpened(true)
    setCommittedRaw(opening(size))
  }

  // What the handlers read: the latest values, without making them depend on a render.
  const wrapper = useRef<HTMLElement | null>(null)
  const committedRef = useRef(committed)
  const live = useRef<View>(committed)
  const sizeRef = useRef(size)
  const frameRef = useRef(frame)
  const maxZoomRef = useRef(maxZoom)
  const motionRef = useRef(motion)
  const animation = useRef<Animation | null>(null)
  const wheelTimer = useRef<number | null>(null)
  const dragged = useRef(false)

  useLayoutEffect(() => {
    sizeRef.current = size
    frameRef.current = frame
    maxZoomRef.current = maxZoom
    motionRef.current = motion
    wrapper.current = wrapperElement
  })

  // The surface's size, kept up to date.
  useEffect(() => {
    if (!surface) return
    const measure = () => {
      const { width, height } = surface.getBoundingClientRect()
      if (width > 0 && height > 0) {
        setSize((was) => (was.width === width && was.height === height ? was : { width, height }))
      }
      setMeasured(true)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(surface)
    return () => {
      observer.disconnect()
    }
  }, [surface])

  const stopAnimation = useCallback(() => {
    animation.current?.cancel()
    animation.current = null
  }, [])

  /** Draws the live view over the committed drawing with a transform only. */
  const show = useCallback((view: View) => {
    live.current = view
    if (!wrapper.current) return
    wrapper.current.style.transform = cssTransform(
      transformBetween(committedRef.current, view, sizeRef.current, frameRef.current),
    )
  }, [])

  useLayoutEffect(() => {
    committedRef.current = committed
    // The new drawing is in place: the transform of the old one goes in the same frame.
    live.current = committed
    if (wrapper.current) wrapper.current.style.transform = ''
  }, [committed])

  /** Moves the live view into the `viewBox`. */
  const commit = useCallback(() => {
    const next = clampView(live.current, sizeRef.current, frameRef.current, maxZoomRef.current)
    setCommittedRaw(next)
  }, [])

  const goTo = useCallback(
    (target: View, animate = true) => {
      const next = clampView(target, sizeRef.current, frameRef.current, maxZoomRef.current)
      stopAnimation()
      if (wheelTimer.current !== null) window.clearTimeout(wheelTimer.current)
      const from = live.current
      const element = wrapper.current
      const canAnimate =
        animate && motionRef.current === 'full' && element !== null && 'animate' in element
      if (!canAnimate) {
        setCommittedRaw(next)
        return
      }
      // The two ends are relative to the drawing that is there now.
      const start = cssTransform(
        transformBetween(committedRef.current, from, sizeRef.current, frameRef.current),
      )
      live.current = next
      const end = cssTransform(
        transformBetween(committedRef.current, next, sizeRef.current, frameRef.current),
      )
      element.style.transform = end
      const running = element.animate([{ transform: start }, { transform: end }], {
        duration: ZOOM_MS,
        easing: 'ease-out',
      })
      animation.current = running
      const finish = () => {
        if (animation.current !== running) return
        animation.current = null
        commit()
      }
      running.onfinish = finish
      running.oncancel = () => {
        if (animation.current === running) animation.current = null
      }
    },
    [stopAnimation, commit],
  )

  const zoomBy = useCallback(
    (factor: number) => {
      const { width, height } = sizeRef.current
      goTo(
        zoomAround(
          live.current,
          sizeRef.current,
          frameRef.current,
          { x: width / 2, y: height / 2 },
          factor,
          maxZoomRef.current,
        ),
      )
    },
    [goTo],
  )

  // The pointers, the wheel and Safari's gestures.
  useEffect(() => {
    if (!surface) return
    const pointers = new Map<number, Point>()
    let start: Point | null = null
    let travelled = 0

    const local = (event: PointerEvent | WheelEvent): Point => {
      const box = surface.getBoundingClientRect()
      return { x: event.clientX - box.left, y: event.clientY - box.top }
    }
    const positions = (): readonly [Point, Point] | null => {
      const [a, b] = [...pointers.values()]
      return a && b ? [a, b] : null
    }

    const onDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return
      stopAnimation()
      if (wheelTimer.current !== null) {
        window.clearTimeout(wheelTimer.current)
        wheelTimer.current = null
        commit()
      }
      if (pointers.size === 0) {
        dragged.current = false
        start = local(event)
        travelled = 0
      }
      pointers.set(event.pointerId, local(event))
      // A second finger starts a pinch, which is never a tap.
      if (pointers.size > 1) {
        dragged.current = true
        travelled = TAP_SLOP
      }
    }

    const onMove = (event: PointerEvent) => {
      const before = pointers.get(event.pointerId)
      if (!before) return
      const now = local(event)
      const was = positions()
      pointers.set(event.pointerId, now)
      const after = positions()
      if (was && after) {
        show(pinch(live.current, sizeRef.current, frameRef.current, was, after, maxZoomRef.current))
        return
      }
      if (pointers.size !== 1) return
      if (start) travelled = Math.max(travelled, distance(start, now))
      if (travelled < TAP_SLOP) return
      if (!dragged.current) {
        dragged.current = true
        // From here on the surface gets the pointer, so a drag that leaves it goes on.
        try {
          surface.setPointerCapture(event.pointerId)
        } catch {
          // A pointer that is gone, or a browser without capture: the drag stops at the edge.
        }
      }
      show(
        panBy(
          live.current,
          sizeRef.current,
          frameRef.current,
          now.x - before.x,
          now.y - before.y,
          maxZoomRef.current,
        ),
      )
    }

    const onUp = (event: PointerEvent) => {
      if (!pointers.delete(event.pointerId)) return
      if (pointers.size > 0) return
      start = null
      if (dragged.current) {
        commit()
        // The click that follows a drag has to be ignored: see `onClickCapture`.
        window.setTimeout(() => {
          dragged.current = false
        }, 0)
      }
    }

    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      stopAnimation()
      const factor = wheelFactor(event.deltaY, event.deltaMode, event.ctrlKey)
      show(
        zoomAround(
          live.current,
          sizeRef.current,
          frameRef.current,
          local(event),
          factor,
          maxZoomRef.current,
        ),
      )
      if (wheelTimer.current !== null) window.clearTimeout(wheelTimer.current)
      wheelTimer.current = window.setTimeout(() => {
        wheelTimer.current = null
        commit()
      }, WHEEL_SETTLE_MS)
    }

    // Safari on iOS and macOS zooms the whole page with its own gesture events: not on the map.
    const stop = (event: Event) => {
      event.preventDefault()
    }

    surface.addEventListener('pointerdown', onDown)
    surface.addEventListener('pointermove', onMove)
    surface.addEventListener('pointerup', onUp)
    surface.addEventListener('pointercancel', onUp)
    surface.addEventListener('wheel', onWheel, { passive: false })
    surface.addEventListener('gesturestart', stop)
    surface.addEventListener('gesturechange', stop)
    return () => {
      surface.removeEventListener('pointerdown', onDown)
      surface.removeEventListener('pointermove', onMove)
      surface.removeEventListener('pointerup', onUp)
      surface.removeEventListener('pointercancel', onUp)
      surface.removeEventListener('wheel', onWheel)
      surface.removeEventListener('gesturestart', stop)
      surface.removeEventListener('gesturechange', stop)
      if (wheelTimer.current !== null) window.clearTimeout(wheelTimer.current)
    }
  }, [surface, show, commit, stopAnimation])

  const onClickCapture = useCallback((event: ReactMouseEvent) => {
    if (!dragged.current) return
    event.preventDefault()
    event.stopPropagation()
  }, [])

  return {
    view: committed,
    size,
    opened,
    attachSurface: setSurface,
    attachWrapper: setWrapperElement,
    onClickCapture,
    zoomBy,
    goTo,
  }
}
