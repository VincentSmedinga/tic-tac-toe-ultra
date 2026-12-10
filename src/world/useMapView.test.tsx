import { useEffect } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Box, View } from './mapView.ts'
import { MAX_ZOOM, MAX_ZOOMS } from './mapView.ts'
import { useMapView } from './useMapView.ts'
import type { MapView } from './useMapView.ts'

const frame: Box = { x: -100, y: -200, w: 200, h: 400 }

let latest: Pick<MapView, 'zoomBy' | 'goTo'> | null = null

/** The map on a surface, the way the screen has it: a click on the inner button is a tap on a country. */
function Surface({ onTap, maxZoom }: { onTap: () => void; maxZoom?: number }) {
  const { view, attachSurface, attachWrapper, onClickCapture, zoomBy, goTo } = useMapView(
    frame,
    'off',
    null,
    maxZoom,
  )
  useEffect(() => {
    latest = { zoomBy, goTo }
  })
  return (
    <div data-testid="surface" ref={attachSurface} onClickCapture={onClickCapture}>
      <div data-testid="wrapper" ref={attachWrapper}>
        <button type="button" onClick={onTap}>
          country
        </button>
      </div>
      <output data-testid="view">{`${view.cx.toFixed(1)} ${view.cy.toFixed(1)} ${view.zoom.toFixed(2)}`}</output>
    </div>
  )
}

const view = (): View => {
  const [cx = 0, cy = 0, zoom = 0] = screen.getByTestId('view').textContent.split(' ').map(Number)
  return { cx, cy, zoom }
}

function pointer(type: string, id: number, x: number, y: number) {
  fireEvent(
    screen.getByTestId('surface'),
    new PointerEvent(type, {
      pointerId: id,
      clientX: x,
      clientY: y,
      button: 0,
      bubbles: true,
      pointerType: 'touch',
    }),
  )
}

function zoomedIn() {
  const tap = vi.fn()
  render(<Surface onTap={tap} />)
  act(() => {
    latest?.goTo({ cx: 0, cy: 0, zoom: 4 }, false)
  })
  return tap
}

describe('pan and zoom of the map', () => {
  it('starts on the whole map', () => {
    render(<Surface onTap={() => undefined} />)
    expect(view()).toEqual({ cx: 0, cy: 0, zoom: 1 })
  })

  it('goes to a view, in range', () => {
    zoomedIn()
    expect(view().zoom).toBe(4)
    act(() => {
      latest?.goTo({ cx: 0, cy: 0, zoom: 99 }, false)
    })
    expect(view().zoom).toBe(MAX_ZOOM)
  })

  it('goes as far in as the map’s own maximum', () => {
    render(<Surface onTap={() => undefined} maxZoom={MAX_ZOOMS.asia} />)
    act(() => {
      latest?.goTo({ cx: 0, cy: 0, zoom: 99 }, false)
    })
    expect(view().zoom).toBe(32)
    for (let step = 0; step < 3; step++) {
      act(() => {
        latest?.zoomBy(1 / 2)
      })
    }
    expect(view().zoom).toBe(4)
  })

  it('moves only the transform while a finger drags, and the view when it lifts', () => {
    zoomedIn()
    const wrapper = screen.getByTestId('wrapper')
    pointer('pointerdown', 1, 100, 100)
    pointer('pointermove', 1, 140, 100)
    // Still the drawn view: only a transform moves what is shown.
    expect(view().cx).toBe(0)
    expect(wrapper.style.transform).toContain('translate(40px')
    act(() => {
      pointer('pointerup', 1, 140, 100)
    })
    expect(wrapper.style.transform).toBe('')
    // The map followed the finger to the right: the middle of the view moved to the left.
    expect(view().cx).toBeLessThan(0)
  })

  it('counts a small move as a tap and a big one as a drag that is not a tap', async () => {
    const tap = zoomedIn()
    pointer('pointerdown', 1, 100, 100)
    pointer('pointermove', 1, 104, 103)
    act(() => {
      pointer('pointerup', 1, 104, 103)
    })
    fireEvent.click(screen.getByRole('button', { name: 'country' }))
    expect(tap).toHaveBeenCalledTimes(1)
    expect(view().cx).toBe(0)

    pointer('pointerdown', 1, 100, 100)
    pointer('pointermove', 1, 130, 100)
    act(() => {
      pointer('pointerup', 1, 130, 100)
    })
    // The click that ends a drag lands on whatever is under the finger: it is not a tap.
    fireEvent.click(screen.getByRole('button', { name: 'country' }))
    expect(tap).toHaveBeenCalledTimes(1)
    // A tap after it counts again.
    await waitFor(() => {
      fireEvent.click(screen.getByRole('button', { name: 'country' }))
      expect(tap).toHaveBeenCalledTimes(2)
    })
  })

  it('pinches with two fingers', () => {
    zoomedIn()
    pointer('pointerdown', 1, 150, 200)
    pointer('pointerdown', 2, 250, 200)
    pointer('pointermove', 2, 350, 200)
    act(() => {
      pointer('pointerup', 2, 350, 200)
      pointer('pointerup', 1, 150, 200)
    })
    expect(view().zoom).toBeGreaterThan(4)
  })

  it('zooms with the wheel, and with a trackpad’s pinch, then moves into the viewBox', async () => {
    zoomedIn()
    const surface = screen.getByTestId('surface')
    fireEvent.wheel(surface, { deltaY: -100, ctrlKey: true, clientX: 50, clientY: 50 })
    // Still only a transform.
    expect(view().zoom).toBe(4)
    expect(screen.getByTestId('wrapper').style.transform).toContain('scale(')
    await waitFor(() => {
      expect(view().zoom).toBeGreaterThan(4)
    })
    expect(screen.getByTestId('wrapper').style.transform).toBe('')
  })

  it('stops Safari’s own pinch of the page on the map', () => {
    zoomedIn()
    const start = new Event('gesturestart', { bubbles: true, cancelable: true })
    screen.getByTestId('surface').dispatchEvent(start)
    expect(start.defaultPrevented).toBe(true)
    const change = new Event('gesturechange', { bubbles: true, cancelable: true })
    screen.getByTestId('surface').dispatchEvent(change)
    expect(change.defaultPrevented).toBe(true)
  })

  it('zooms by a factor around the middle', () => {
    zoomedIn()
    act(() => {
      latest?.zoomBy(2)
    })
    expect(view().zoom).toBe(8)
    act(() => {
      latest?.zoomBy(0.25)
    })
    expect(view().zoom).toBe(2)
  })

  it('ignores a click of the right mouse button', () => {
    zoomedIn()
    fireEvent(
      screen.getByTestId('surface'),
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 5,
        clientY: 5,
        button: 2,
        pointerType: 'mouse',
      }),
    )
    pointer('pointermove', 1, 90, 90)
    expect(screen.getByTestId('wrapper').style.transform).toBe('')
  })
})
