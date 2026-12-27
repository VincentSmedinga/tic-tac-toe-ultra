import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MapId } from '../../shared/world/maps.ts'

/** The drawing of a map as the server would answer it. */
function file(id: MapId): string {
  const name = {
    europe: 'map.topo.json',
    asia: 'asia-map.topo.json',
    eurasia: 'eurasia-map.topo.json',
  }[id]
  return readFileSync(join(import.meta.dirname, '../../shared/world', name), 'utf8')
}

/** A fresh `loadWorldMap`, without what an earlier test loaded. */
async function fresh() {
  vi.resetModules()
  return (await import('./loadMap.ts')).loadWorldMap
}

const fetched = vi.fn<(url: string) => Promise<Response>>()

beforeEach(() => {
  fetched.mockReset()
  vi.stubGlobal('fetch', fetched)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const answer = (id: MapId) => Promise.resolve(new Response(file(id)))

describe('loading a map to draw', () => {
  it('fetches only the map asked for, each from its own file', async () => {
    const loadWorldMap = await fresh()
    fetched.mockImplementation((url) => answer(/(^|\/)asia-map/.test(url) ? 'asia' : 'europe'))
    const asia = await loadWorldMap('asia')
    expect(fetched).toHaveBeenCalledTimes(1)
    expect(fetched.mock.calls[0]?.[0]).toMatch(/asia-map\.topo\.json/)
    expect(asia.land.JPN).toBeDefined()
    expect(asia.land.NLD).toBeUndefined()
    const europe = await loadWorldMap()
    expect(fetched).toHaveBeenCalledTimes(2)
    expect(fetched.mock.calls[1]?.[0]).not.toMatch(/asia-map/)
    expect(europe.land.NLD).toBeDefined()
  })

  it('fetches the file of Eurasia only for Eurasia, and not for the others', async () => {
    const loadWorldMap = await fresh()
    fetched.mockImplementation((url) => answer(url.includes('eurasia-map') ? 'eurasia' : 'europe'))
    await loadWorldMap('europe')
    expect(fetched.mock.calls.map(([url]) => url).join()).not.toMatch(/eurasia-map/)
    const eurasia = await loadWorldMap('eurasia')
    expect(fetched.mock.calls[1]?.[0]).toMatch(/eurasia-map\.topo\.json/)
    expect(eurasia.land.NLD).toBeDefined()
    expect(eurasia.land.JPN).toBeDefined()
    expect(eurasia.land.RUS).toBeDefined()
  })

  it('gives the same map when it is asked again', async () => {
    const loadWorldMap = await fresh()
    fetched.mockImplementation(() => answer('asia'))
    const first = await loadWorldMap('asia')
    expect(await loadWorldMap('asia')).toBe(first)
    expect(fetched).toHaveBeenCalledTimes(1)
  })

  it('tries a map again after it failed, and keeps the other', async () => {
    const loadWorldMap = await fresh()
    fetched.mockImplementation((url) =>
      url.includes('asia-map')
        ? Promise.resolve(new Response('', { status: 503 }))
        : answer('europe'),
    )
    const europe = await loadWorldMap('europe')
    await expect(loadWorldMap('asia')).rejects.toThrow('503')
    fetched.mockImplementation(() => answer('asia'))
    expect((await loadWorldMap('asia')).land.JPN).toBeDefined()
    expect(await loadWorldMap('europe')).toBe(europe)
  })
})
