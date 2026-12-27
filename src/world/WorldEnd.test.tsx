import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EURASIA } from '../../shared/world/eurasia.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import type { LoadMap } from './loadMap.ts'
import { afterBattle } from './testApi.ts'
import { realGeometry } from './testMap.ts'
import { WorldEnd } from './WorldEnd.tsx'

const nearlyAll = EURASIA.map(({ code }) => code).filter((code) => code !== 'MLT')
const load: LoadMap = (id) => Promise.resolve(realGeometry(id))

describe.each([
  ['nl', 'Eurazië is van jou! Alle 93 landen, in 23 dagen.'],
  ['en', 'Eurasia is yours! All 93 countries, in 23 days.'],
  ['fy', 'Euraazje is fan dy! Alle 93 lannen, yn 23 dagen.'],
] as const)('the end of a world on Eurasia in %s', (language, heading) => {
  it('says the map’s name and all 93 countries, over a small map of Eurasia', async () => {
    setLanguage(language)
    const view = afterBattle('attacker', 'MLT', nearlyAll, { days: 23, mapId: 'eurasia' })
    const { container } = render(<WorldEnd view={view} load={load} />)
    expect(screen.getByRole('heading', { name: heading })).toBeVisible()
    await waitFor(() => {
      expect(container.querySelectorAll('svg.world-mini')).toHaveLength(1)
    })
    expect(container.querySelectorAll('path.world-land[data-holder="me"]').length).toBe(93)
    expect(dutchLeaks(language)).toEqual([])
  })
})
