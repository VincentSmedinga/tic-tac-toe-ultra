import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EUROPE } from '../../shared/world/europe.ts'
import { finishBattle, startBattle } from '../../shared/world/rules.ts'
import type { WorldMap } from '../../shared/world/rules.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import { WorldScreen } from './WorldScreen.tsx'
import type { WorldScreenProps } from './WorldScreen.tsx'
import { ME, sampleWorld } from './sample.ts'
import { realGeometry } from './testMap.ts'

const load = () => Promise.resolve(realGeometry())
const loadEurasia = () => Promise.resolve(realGeometry('eurasia'))

function playing(extra: Partial<Extract<WorldScreenProps, { mode: 'play' }>> = {}) {
  return {
    mode: 'play',
    // The Netherlands and Belgium are yours: the advice is Denmark, an easy country that opens four.
    world: sampleWorld(['BEL']),
    me: ME,
    load,
    onClose: vi.fn(),
    onAttack: vi.fn(),
    ...extra,
  } satisfies WorldScreenProps
}

async function shown(props: WorldScreenProps) {
  const user = userEvent.setup()
  const view = render(<WorldScreen {...props} />)
  await waitFor(() => {
    expect(document.querySelector('svg.world-map')).not.toBeNull()
  })
  return { user, ...view }
}

const land = (code: string) => {
  const found = document.querySelector(`path.world-land[data-code="${code}"]`)
  if (!found) throw new Error(`no land for ${code}`)
  return found
}
const target = (code: string) => document.querySelector(`path.world-target[data-code="${code}"]`)
const outline = () => document.querySelectorAll('path.world-advice-line')
const pin = () => document.querySelector('.world-advice-pin')
const card = () => screen.getByRole('region', { name: /Gekozen land|Chosen country|Keazen lân/ })
/** The country the outline is on. */
const advised = () => {
  const d = outline()[0]?.getAttribute('d')
  return [...document.querySelectorAll('path.world-target')]
    .find((each) => each.getAttribute('d') === d)
    ?.getAttribute('data-code')
}
const edgeButton = () => screen.queryByRole('button', { name: /^(Advies|Advice|Advys): .*, / })

/** Europe with every easy country made `to`, so that the advice is of that level. */
const levelled = (to: 'medium' | 'hard'): WorldMap => EUROPE.map((each) => ({ ...each, level: to }))

describe('the advice on the map in Dutch', () => {
  it('marks the advised country with an outline and a pin, and names it in its button', async () => {
    await shown(playing())
    expect(outline()).toHaveLength(1)
    expect(outline()[0]?.getAttribute('d')).toBe(land('DNK').getAttribute('d'))
    expect(pin()).toHaveTextContent('Advies')
    expect(target('DNK')).toHaveAttribute('aria-label', 'Denemarken, Makkelijk, advies')
    expect(target('FRA')?.getAttribute('aria-label')).toBe('Frankrijk, Moeilijk')
    // The country stays the button, and the mark is no button of its own.
    expect(target('DNK')).toHaveAttribute('role', 'button')
    expect(pin()?.closest('[role="button"]')).toBeNull()
    expect(edgeButton()).toBeNull()
  })

  it('says why on the card of the advised country, and on no other', async () => {
    const props = playing()
    const { user } = await shown(props)
    await user.click(land('DNK'))
    expect(
      within(card()).getByText('Ons advies. Dat win je zeker. Het opent 4 landen erna.'),
    ).toBeInTheDocument()
    await user.click(within(card()).getByRole('button', { name: 'Val Denemarken aan' }))
    expect(props.onAttack).toHaveBeenCalledExactlyOnceWith('DNK')
    await user.click(land('FRA'))
    expect(within(card()).queryByText(/Ons advies/)).toBeNull()
  })

  it('says a likely draw for a medium country', async () => {
    const map = levelled('medium')
    const { user } = await shown(playing({ map }))
    await user.click(land(advised() ?? 'none'))
    expect(
      within(card()).getByText(
        /^Ons advies\. Een gelijkspel is waarschijnlijk, winnen kan\. Het opent \d+ landen? erna\.$/,
      ),
    ).toBeInTheDocument()
  })

  it('says there is no good choice in the strip when every country to attack is hard', async () => {
    await shown(playing({ map: levelled('hard') }))
    expect(
      screen.getByText('Nog geen goede keuze: elk land dat je kunt aanvallen is moeilijk.'),
    ).toBeInTheDocument()
    expect(outline()).toHaveLength(0)
    expect(pin()).toBeNull()
    expect(edgeButton()).toBeNull()
    expect(document.querySelector('path.world-target[aria-label$=", advies"]')).toBeNull()
  })

  it('shows nothing when there is nothing to advise or no way to attack', async () => {
    const { unmount } = await shown(playing({ lost: true }))
    expect(outline()).toHaveLength(0)
    unmount()
    const over = playing({ world: { ...sampleWorld(['BEL']), endedAt: 5 } })
    const ended = await shown(over)
    expect(outline()).toHaveLength(0)
    expect(pin()).toBeNull()
    ended.unmount()
    const choose = await shown({
      mode: 'choose',
      shape: 'cross',
      load,
      onClose: vi.fn(),
      onChoose: vi.fn(),
    })
    expect(outline()).toHaveLength(0)
    expect(screen.queryByText(/Nog geen goede keuze/)).toBeNull()
    choose.unmount()
    const watching = await shown(playing({ me: 'somebody-else' }))
    expect(outline()).toHaveLength(0)
    watching.unmount()
  })

  it('moves to another country after a battle, without a reload', async () => {
    const world = sampleWorld(['BEL'])
    const view = await shown(playing({ world }))
    expect(outline()[0]?.getAttribute('d')).toBe(land('DNK').getAttribute('d'))
    const present = new Set([ME])
    const started = startBattle(world, EUROPE, ME, 'DNK', present, 3)
    if (!started.ok) throw new Error('not started')
    const finished = finishBattle(started.world, {
      country: 'DNK',
      attacker: ME,
      result: 'attacker',
      gameId: 'game-DNK',
      now: 4,
    })
    if (!finished.ok) throw new Error('not finished')
    view.rerender(<WorldScreen {...playing({ world: finished.world })} />)
    await waitFor(() => {
      expect(target('DNK')).toBeNull()
    })
    expect(outline()).toHaveLength(1)
    expect(outline()[0]?.getAttribute('d')).not.toBe(land('DNK').getAttribute('d'))
  })
})

describe('the advice when the country is off the screen, in Dutch', () => {
  const world = () => sampleWorld(['DEU', 'CZE'], 0, 'POL', 'eurasia')
  const props = () => playing({ mapId: 'eurasia', world: world(), load: loadEurasia })

  it('has a button on the edge that moves to the country and opens its card', async () => {
    const { user } = await shown(props())
    expect(edgeButton()).toBeNull()
    for (let step = 0; step < 8; step++) {
      await user.click(screen.getByRole('button', { name: 'Inzoomen' }))
    }
    // Zoomed all the way in on the middle of the map: the advised country is somewhere else.
    const button = screen.getByRole('button', { name: /^Advies: .*, ga naar de kaart$/ })
    expect(button).toHaveTextContent(/^Advies: /)
    await user.click(button)
    expect(within(card()).getByText(/^Ons advies\./)).toBeInTheDocument()
    expect(props().onAttack).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: /ga naar de kaart$/ })).toBeNull()
  })

  it('comes after the zoom buttons in the order of the tab key, and Escape puts the card away first', async () => {
    const { user } = await shown(props())
    for (let step = 0; step < 8; step++) {
      await user.click(screen.getByRole('button', { name: 'Inzoomen' }))
    }
    const zoomOut = screen.getByRole('button', { name: 'Uitzoomen' })
    const go = screen.getByRole('button', { name: /ga naar de kaart$/ })
    expect(zoomOut.compareDocumentPosition(go) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await user.click(go)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: /Gekozen land/ })).toBeNull()
    expect(screen.getByRole('dialog', { name: 'Eurazië' })).toBeInTheDocument()
  })

  it('gives the focus to the button of the card when it is used with the keyboard', async () => {
    const { user } = await shown(props())
    for (let step = 0; step < 8; step++) {
      await user.click(screen.getByRole('button', { name: 'Inzoomen' }))
    }
    screen.getByRole('button', { name: /ga naar de kaart$/ }).focus()
    await user.keyboard('{Enter}')
    expect(within(card()).getByRole('button', { name: /^Val .* aan$/ })).toHaveFocus()
  })
})

describe.each([
  {
    id: 'en',
    mark: 'Advice',
    name: 'Denmark, Easy, advice',
    easy: 'Our advice. You are sure to win this one. It opens 4 countries after it.',
    hard: 'No good choice yet: every country you can attack is hard.',
    attack: 'Attack Denmark',
    go: /^Advice: .*, go to the map$/,
    medium:
      /^Our advice\. A draw is likely, but you can win\. It opens \d+ countr(y|ies) after it\.$/,
  },
  {
    id: 'fy',
    mark: 'Advys',
    name: 'Denemarken, Maklik, advys',
    easy: 'Us advys. Dat winst grif. It iepenet 4 lannen dernei.',
    hard: 'Noch gjin goede kar: elk lân datst oanfalle kinst, is dreech.',
    attack: 'Fal Denemarken oan',
    go: /^Advys: .*, gean nei de kaart$/,
    medium:
      /^Us advys\. In lykspul is wierskynlik; in oerwinning is mooglik\. It iepenet \d+ (lân|lannen) dernei\.$/,
  },
] as const)('the advice in $id', (texts) => {
  it('has no Dutch on the map, the card or the strip', async () => {
    setLanguage(texts.id)
    const { user } = await shown(playing())
    expect(pin()).toHaveTextContent(texts.mark)
    expect(target('DNK')?.getAttribute('aria-label')).toMatch(/advice|advys$/)
    await user.click(land('DNK'))
    expect(within(card()).getByText(texts.easy)).toBeInTheDocument()
    expect(within(card()).getByRole('button', { name: texts.attack })).toBeInTheDocument()
    expect(dutchLeaks(texts.id)).toEqual([])
  })

  it('says a likely draw for medium, and that there is no good choice for hard', async () => {
    setLanguage(texts.id)
    const medium = await shown(playing({ map: levelled('medium') }))
    await medium.user.click(land(advised() ?? 'none'))
    expect(within(card()).getByText(texts.medium)).toBeInTheDocument()
    expect(dutchLeaks(texts.id)).toEqual([])
    medium.unmount()
    await shown(playing({ map: levelled('hard') }))
    expect(screen.getByText(texts.hard)).toBeInTheDocument()
    expect(dutchLeaks(texts.id)).toEqual([])
  })

  it('has the button for a country off screen, without Dutch', async () => {
    setLanguage(texts.id)
    const { user } = await shown(
      playing({
        mapId: 'eurasia',
        world: sampleWorld(['DEU', 'CZE'], 0, 'POL', 'eurasia'),
        load: loadEurasia,
      }),
    )
    const zoomIn = screen.getByRole('button', { name: /^(Zoom in|Ynzoome)$/ })
    for (let step = 0; step < 8; step++) await user.click(zoomIn)
    expect(screen.getByRole('button', { name: texts.go })).toBeInTheDocument()
    expect(dutchLeaks(texts.id)).toEqual([])
  })
})
