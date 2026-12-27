/**
 * Where the advised country is compared with what the map shows (issue #275): whether it is on
 * screen at all, and when it is not, where the button on the edge of the map goes and which way its
 * arrow points. Pure, tested without a browser (`adviceMark.test.ts`).
 */
import { pixelsPerUnit, viewBoxOf } from './mapView.ts'
import type { Box, Point, Size, View } from './mapView.ts'

/** The size of the edge button, about: two lines of 140 px at most. */
const BUTTON = { width: 140, height: 52 }
/** Under the bar, its strip and the zoom buttons. */
const TOP_CLEAR = 120
/** Between the button and the edge of the map. */
const GAP = 8
/** How much of the screen the card may take from the bottom (`.world-card`: 45dvh). */
const CARD_SHARE = 0.45

/** Whether any of a country's land is on the screen. */
export function isOnScreen(land: Box, view: View, size: Size, frame: Box): boolean {
  const shown = viewBoxOf(view, size, frame)
  return (
    land.x < shown.x + shown.w &&
    land.x + land.w > shown.x &&
    land.y < shown.y + shown.h &&
    land.y + land.h > shown.y
  )
}

/** The edge button: the middle of it on the surface, in pixels, and where its arrow points, in degrees. */
export interface EdgeSpot {
  readonly x: number
  readonly y: number
  /** 0 points right, 90 down. */
  readonly angle: number
}

/**
 * Where the button goes for a country at `spot` that is off screen: on the line from the middle of
 * the surface to it, on the edge of the room left clear of the bar (top), the zoom buttons (top
 * right) and the card (bottom, when there is one).
 */
export function edgeSpot(
  spot: Point,
  view: View,
  size: Size,
  frame: Box,
  withCard: boolean,
): EdgeSpot {
  const shown = viewBoxOf(view, size, frame)
  const scale = pixelsPerUnit(view, size, frame)
  const dx = (spot.x - shown.x) * scale - size.width / 2
  const dy = (spot.y - shown.y) * scale - size.height / 2
  const halfW = BUTTON.width / 2 + GAP
  const halfH = BUTTON.height / 2
  const left = halfW
  const right = Math.max(left, size.width - halfW)
  const top = TOP_CLEAR + halfH
  const bottom = Math.max(
    top,
    size.height - GAP - halfH - (withCard ? size.height * CARD_SHARE : 0),
  )
  const middle = { x: size.width / 2, y: size.height / 2 }
  // How far along the line the room's edge is: the first side it reaches.
  const along = Math.min(
    dx > 0 ? (right - middle.x) / dx : dx < 0 ? (left - middle.x) / dx : Infinity,
    dy > 0 ? (bottom - middle.y) / dy : dy < 0 ? (top - middle.y) / dy : Infinity,
  )
  const reach = Number.isFinite(along) ? Math.max(0, Math.min(1, along)) : 0
  return {
    x: Math.min(right, Math.max(left, middle.x + dx * reach)),
    y: Math.min(bottom, Math.max(top, middle.y + dy * reach)),
    angle: (Math.atan2(dy, dx) * 180) / Math.PI,
  }
}
