import { useCallback, useEffect, useState } from 'react'
import type { MapGeometry } from './geometry.ts'

export type LoadedMap =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly geometry: MapGeometry }
  | { readonly status: 'failed' }

/** Loads the map to draw, and again when it is asked to. */
export function useGeometry(load: () => Promise<MapGeometry>): {
  loaded: LoadedMap
  retry: () => void
} {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ attempt: number; loaded: LoadedMap } | null>(null)
  useEffect(() => {
    let current = true
    load().then(
      (geometry) => {
        if (current) setResult({ attempt, loaded: { status: 'ready', geometry } })
      },
      () => {
        if (current) setResult({ attempt, loaded: { status: 'failed' } })
      },
    )
    return () => {
      current = false
    }
  }, [load, attempt])
  const loaded: LoadedMap = result?.attempt === attempt ? result.loaded : { status: 'loading' }
  const retry = useCallback(() => {
    setAttempt((was) => was + 1)
  }, [])
  return { loaded, retry }
}
