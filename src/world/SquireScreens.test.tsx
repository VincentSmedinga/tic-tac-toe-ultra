import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { WORLD_MAPS } from '../../shared/world/maps.ts'
import type { MapId } from '../../shared/world/maps.ts'
import { finishBattle, startBattle } from '../../shared/world/rules.ts'
import type { Owner, World } from '../../shared/world/rules.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import { getToken } from '../online/identity.ts'
import type { Thinker } from '../play/think.ts'
import { worldOf } from './model.ts'
import { ME, sampleWorld } from './sample.ts'
import { fakeWorld, SANNE, togetherView, WORLD_ID, worldWith, YOU } from './testApi.ts'
import type { FakeWorld } from './testApi.ts'
import { realGeometry } from './testMap.ts'
import { WorldPage } from './WorldPage.tsx'
import { WorldScreen } from './WorldScreen.tsx'
import type { WorldScreenProps } from './WorldScreen.tsx'

const load = (id: MapId) => Promise.resolve(realGeometry(id))
const mine: Owner = { kind: 'player', id: ME }
const bot = (country: string): Owner => ({ kind: 'bot', country })

/** A world of the stories with other owners, and these names given. */
function withOwners(
  world: World,
  owners: Record<string, Owner>,
  squires: readonly string[] = [],
): World {
  return { ...world, owners: { ...world.owners, ...owners }, squires }
}

/** You have the Netherlands, Belgium and Germany, and Belgium is your squire. */
const named = () => withOwners(sampleWorld(['BEL', 'DEU']), {}, ['BEL'])
/** France has taken Poland and Czechia. */
const taken = () => withOwners(sampleWorld(['BEL', 'DEU']), { POL: bot('FRA'), CZE: bot('FRA') })
/** France has won the world: it defended your last life, and your countries are its squires. */
function botWon(): World {
  const map = WORLD_MAPS.europe
  const begun = startBattle(sampleWorld(['BEL', 'DEU'], 2), map, ME, 'FRA', new Set([ME]), 1)
  if (!begun.ok) throw new Error(begun.error)
  const ended = finishBattle(begun.world, {
    country: 'FRA',
    attacker: ME,
    result: 'defender',
    gameId: 'game-lost',
    now: 2,
  })
  if (!ended.ok) throw new Error('the battle was not finished')
  return ended.world
}
/** China has taken Mongolia, in Asia, where you begin in Japan. */
const inAsia = () =>
  withOwners(sampleWorld([], 0, 'JPN', 'asia'), { KOR: mine, MNG: bot('CHN') }, ['KOR'])

async function shown(
  world: World,
  extra: Partial<Extract<WorldScreenProps, { mode: 'play' }>> = {},
  mapId: MapId = 'europe',
) {
  const user = userEvent.setup()
  const view = render(
    <WorldScreen
      mode="play"
      world={world}
      me={ME}
      mapId={mapId}
      load={() => load(mapId)}
      onClose={vi.fn()}
      onAttack={vi.fn()}
      {...extra}
    />,
  )
  await waitFor(() => {
    expect(document.querySelector('svg.world-map')).not.toBeNull()
  })
  return { user, ...view }
}

function land(code: string): Element {
  const found = document.querySelector(`path.world-land[data-code="${code}"]`)
  if (!found) throw new Error(`no land for ${code}`)
  return found
}

const card = () => screen.getByRole('region', { name: /Gekozen land|Chosen country|Keazen lân/ })
const squireDots = () =>
  [...document.querySelectorAll('path.world-squire')].map((path) => path.getAttribute('data-code'))
const links = () =>
  [...document.querySelectorAll('.world-squire-links > g')].map((each) =>
    each.getAttribute('data-code'),
  )
const rowText = (name: string) =>
  screen.getByText(name, { selector: '.world-row-name' }).closest('li')?.textContent

describe('squires on the map', () => {
  it('looks as it did in a world without any', async () => {
    const { user } = await shown(sampleWorld(['BEL']))
    expect(squireDots()).toEqual([])
    expect(screen.getByRole('img', { name: /De kaart van Europa/ })).not.toHaveAccessibleName(
      /schildknaap/,
    )
    await user.click(screen.getByRole('button', { name: 'Lijst' }))
    expect(screen.queryByText('Schildknaap')).toBeNull()
  })

  it('draws your squires with dots and says how many there are', async () => {
    await shown(named())
    expect(squireDots()).toEqual(['BEL'])
    expect(
      screen.getByRole('img', { name: /1 van jouw landen is je schildknaap\.$/ }),
    ).toBeInTheDocument()
    expect(screen.getByText('3 van 47 landen')).toBeInTheDocument()
  })

  it('joins a squire to your first country when either of them is chosen', async () => {
    const { user } = await shown(named())
    expect(links()).toEqual([])
    await user.click(land('BEL'))
    expect(links()).toEqual(['BEL'])
    expect(document.querySelector('.world-squire-pill')).toHaveTextContent('schildknaap')
    await user.click(land('NLD'))
    expect(links()).toEqual(['BEL'])
    await user.click(land('DEU'))
    expect(links()).toEqual([])
  })

  it('keeps the pill off both ends of a line between small neighbours', async () => {
    const { user } = await shown(named())
    await user.click(land('BEL'))
    const number = (element: Element, name: string) => Number(element.getAttribute(name))
    const pill = document.querySelector('.world-squire-pill rect')
    const ends = [...document.querySelectorAll('.world-squire-end')]
    expect(ends).toHaveLength(2)
    for (const end of ends) {
      if (!pill) throw new Error('no pill')
      const [x, y] = [number(end, 'cx'), number(end, 'cy')]
      const covered =
        x >= number(pill, 'x') &&
        x <= number(pill, 'x') + number(pill, 'width') &&
        y >= number(pill, 'y') &&
        y <= number(pill, 'y') + number(pill, 'height')
      expect(covered).toBe(false)
    }
  })

  it('joins every squire of a bot country to it', async () => {
    const { user } = await shown(taken())
    expect(squireDots()).toEqual(expect.arrayContaining(['POL', 'CZE']))
    await user.click(land('FRA'))
    expect(links()).toEqual(expect.arrayContaining(['POL', 'CZE']))
    expect(links()).toHaveLength(2)
    await user.click(land('POL'))
    expect(links()).toEqual(['POL'])
  })
})

describe('squires on the card', () => {
  it('says what one of yours is, and whose squire another is', async () => {
    const { user } = await shown(named())
    await user.click(land('BEL'))
    expect(within(card()).getByText('België is je schildknaap.')).toBeInTheDocument()
    expect(within(card()).queryByRole('button', { name: 'Maak schildknaap' })).toBeNull()
  })

  it('says which squires a bot country has, and whose squire a country is', async () => {
    const { user } = await shown(taken())
    await user.click(land('FRA'))
    expect(within(card()).getByText('Frankrijk heeft 2 schildknapen.')).toBeInTheDocument()
    expect(within(card()).getByText(/^(Polen en Tsjechië|Tsjechië en Polen)$/)).toBeInTheDocument()
    await user.click(land('POL'))
    expect(within(card()).getByText('Polen is schildknaap van Frankrijk.')).toBeInTheDocument()
  })

  it('says it in one sentence for one squire', async () => {
    const world = withOwners(sampleWorld(['BEL', 'DEU']), { POL: bot('FRA') })
    const { user } = await shown(world)
    await user.click(land('FRA'))
    expect(within(card()).getByText('Frankrijk heeft een schildknaap: Polen.')).toBeInTheDocument()
  })

  it('names a country of yours, but not the one you began in', async () => {
    const onName = vi.fn()
    const { user } = await shown(sampleWorld(['BEL']), { onName })
    await user.click(land('NLD'))
    expect(within(card()).queryByRole('button', { name: 'Maak schildknaap' })).toBeNull()
    await user.click(land('BEL'))
    await user.click(within(card()).getByRole('button', { name: 'Maak schildknaap' }))
    expect(onName).toHaveBeenCalledWith('BEL')
  })

  it('waits while the world answers, and can be tried again when it did not', async () => {
    const onName = vi.fn()
    const { user, rerender } = await shown(sampleWorld(['BEL']), { onName })
    await user.click(land('BEL'))
    const props = {
      mode: 'play',
      world: sampleWorld(['BEL']),
      me: ME,
      load: () => load('europe'),
      onClose: vi.fn(),
      onAttack: vi.fn(),
      onName,
    } as const
    rerender(<WorldScreen {...props} naming={new Map([['BEL', 'busy']])} />)
    expect(within(card()).getByRole('button', { name: 'Maak schildknaap' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    rerender(<WorldScreen {...props} naming={new Map([['BEL', 'failed']])} />)
    expect(within(card()).getByRole('alert')).toHaveTextContent('Dat lukte niet.')
    await user.click(within(card()).getByRole('button', { name: 'Probeer opnieuw' }))
    expect(onName).toHaveBeenLastCalledWith('BEL')
    rerender(<WorldScreen {...props} naming={new Map([['BEL', 'done']])} />)
    expect(within(card()).getByText('België is je schildknaap.')).toBeInTheDocument()
    expect(within(card()).getByRole('button', { name: 'Sluit het kaartje' })).toHaveFocus()
  })
})

describe('squires in Lijst', () => {
  it('has a key entry, and says who is whose', async () => {
    const { user } = await shown(named())
    await user.click(screen.getByRole('button', { name: 'Lijst' }))
    expect(screen.getByText('Schildknaap', { selector: 'li' })).toBeInTheDocument()
    expect(screen.getByText('België', { selector: 'li' })).toHaveTextContent(
      'België · Je schildknaap',
    )
  })

  it('lists the squires of a bot that has won the world, though none can be attacked', async () => {
    const { user } = await shown(botWon())
    await user.click(screen.getByRole('button', { name: 'Lijst' }))
    expect(screen.getByRole('heading', { name: 'Schildknapen' })).toBeInTheDocument()
    for (const name of ['Nederland', 'België', 'Duitsland']) {
      expect(rowText(name)).toContain('schildknaap van Frankrijk')
    }
  })

  it('names one of yours with the keyboard, and keeps the focus on the country', async () => {
    const fake = going(['NLD', 'BEL'])
    const { user } = await page(fake)
    screen.getByRole('button', { name: 'Lijst' }).focus()
    await user.keyboard('{Enter}')
    const make = screen.getByRole('button', { name: 'Maak schildknaap', description: 'België' })
    make.focus()
    fake.failNext('nameSquire', 'network')
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('Dat lukte niet.')
    await user.click(screen.getByRole('button', { name: 'Probeer opnieuw' }))
    await waitFor(() => {
      expect(rowText('België')).toContain('Je schildknaap')
    })
    expect(fake.world().squires).toEqual(['BEL'])
    expect(screen.queryByRole('button', { name: 'Maak schildknaap' })).toBeNull()
    expect(screen.getByText('België', { selector: '.world-row-name' }).closest('li')).toHaveFocus()
    // The country you began in can't be named.
    expect(rowText('Nederland')).toBe('Nederland')
  })

  it('says it in the rows of the countries to attack', async () => {
    const { user } = await shown(taken())
    await user.click(screen.getByRole('button', { name: 'Lijst' }))
    expect(rowText('Frankrijk')).toMatch(/heeft schildknapen (Polen en Tsjechië|Tsjechië en Polen)/)
    expect(rowText('Polen')).toContain('schildknaap van Frankrijk')
  })
})

describe.each([
  { language: 'en', locale: 'en' },
  { language: 'fy', locale: 'fy' },
] as const)('squires in $language', ({ language }) => {
  const words = {
    en: {
      has: 'France has 2 squires.',
      of: 'Poland is a squire of France.',
      yours: 'Belgium is your squire.',
      make: 'Make squire',
      list: 'List',
      squires: 'Squires',
      squireOfFrance: 'squire of France',
      rowYours: 'Your squire',
      failed: 'That didn’t work.',
      retry: 'Try again',
    },
    fy: {
      has: 'Frankryk hat 2 skyldknapen.',
      of: 'Poalen is skyldknaap fan Frankryk.',
      yours: 'België is dyn skyldknaap.',
      make: 'Meitsje skyldknaap',
      list: 'Lyst',
      squires: 'Skyldknapen',
      squireOfFrance: 'skyldknaap fan Frankryk',
      rowYours: 'Dyn skyldknaap',
      failed: 'Dat slagge net.',
      retry: 'Besykje it opnij',
    },
  }[language]

  it('has the cards, the lines and Lijst without Dutch on them', async () => {
    act(() => {
      setLanguage(language)
    })
    const { user, container } = await shown(taken())
    await user.click(land('FRA'))
    expect(within(card()).getByText(words.has)).toBeInTheDocument()
    expect(dutchLeaks(language, container)).toEqual([])
    await user.click(land('POL'))
    expect(within(card()).getByText(words.of)).toBeInTheDocument()
    expect(links()).toEqual(['POL'])
    expect(dutchLeaks(language, container)).toEqual([])
    await user.click(screen.getByRole('button', { name: words.list }))
    expect(dutchLeaks(language, container)).toEqual([])
  })

  it('names one of yours in its own words', async () => {
    act(() => {
      setLanguage(language)
    })
    const onName = vi.fn()
    const { user, container } = await shown(named(), { onName })
    await user.click(land('BEL'))
    expect(within(card()).getByText(words.yours)).toBeInTheDocument()
    await user.click(land('DEU'))
    expect(within(card()).getByRole('button', { name: words.make })).toBeInTheDocument()
    expect(dutchLeaks(language, container)).toEqual([])
  })

  it('names your own squires in Lijst, and says when naming failed', async () => {
    act(() => {
      setLanguage(language)
    })
    const world = withOwners(sampleWorld(['BEL', 'DEU', 'LUX']), {}, ['BEL'])
    const { user, container } = await shown(world, {
      onName: vi.fn(),
      naming: new Map([['LUX', 'failed']]),
    })
    await user.click(screen.getByRole('button', { name: words.list }))
    expect(screen.getByText(words.rowYours)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: words.make })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(words.failed)
    expect(screen.getByRole('button', { name: words.retry })).toBeInTheDocument()
    expect(dutchLeaks(language, container)).toEqual([])
  })

  it('lists the squires of a bot that has won the world', async () => {
    act(() => {
      setLanguage(language)
    })
    const { user, container } = await shown(botWon())
    await user.click(screen.getByRole('button', { name: words.list }))
    expect(screen.getByRole('heading', { name: words.squires })).toBeInTheDocument()
    expect(screen.getAllByText(words.squireOfFrance)).toHaveLength(3)
    expect(dutchLeaks(language, container)).toEqual([])
  })

  it('says it on the map of Asia too', async () => {
    act(() => {
      setLanguage(language)
    })
    const { user, container } = await shown(inAsia(), {}, 'asia')
    expect(squireDots()).toEqual(expect.arrayContaining(['KOR', 'MNG']))
    await user.click(land('CHN'))
    expect(links()).toEqual(['MNG'])
    await user.click(land('KOR'))
    expect(links()).toEqual(['KOR'])
    expect(dutchLeaks(language, container)).toEqual([])
  })
})

describe('squires in a world played together', () => {
  it('shows another player’s squires as theirs', async () => {
    const view = togetherView()
    const sanne: Owner = { kind: 'player', id: SANNE }
    const world = worldOf({ ...view, owners: { ...view.owners, POL: sanne }, squires: ['POL'] })
    const { user } = await shown(world, { me: YOU })
    expect(squireDots()).toEqual(['POL'])
    expect(screen.getByRole('img', { name: /De kaart van Europa/ })).not.toHaveAccessibleName(
      /schildknaap/,
    )
    await user.click(land('POL'))
    expect(within(card()).getByText('Polen is schildknaap van Sanne.')).toBeInTheDocument()
    expect(links()).toEqual(['POL'])
  })
})

/* -------------------------------------------------------------------------------------------- */

const atOnce = () => 0
type Cells = readonly (readonly [number, number])[]

function thinks(cells: Cells): Thinker {
  const left = [...cells]
  return () => {
    const next = left.shift()
    return Promise.resolve(next ? { y: next[0] - 1, x: next[1] - 1 } : null)
  }
}

const WIN: Cells = [
  [1, 1],
  [1, 2],
  [1, 3],
  [1, 4],
  [1, 5],
]
const BOT_LOSING: Cells = [
  [7, 1],
  [7, 2],
  [7, 3],
  [7, 4],
]

const cell = (y: number, x: number) =>
  screen.getByRole('button', {
    name: new RegExp(`^(Rij|Row|Rige) ${y.toString()}, (kolom|column) ${x.toString()}:`),
  })

async function page(fake: FakeWorld, think: Thinker = thinks(BOT_LOSING)) {
  const user = userEvent.setup()
  const view = render(
    <WorldPage id={WORLD_ID} api={fake.api} think={think} pause={atOnce} load={load} />,
  )
  await waitFor(() => {
    expect(document.querySelector('svg.world-map')).not.toBeNull()
  })
  return { user, ...view }
}

async function winBelgium(user: ReturnType<typeof userEvent.setup>) {
  await user.click(land('BEL'))
  await user.click(screen.getByRole('button', { name: /^(Val|Attack|Fal) / }))
  await screen.findByRole('button', { name: /^(Rij|Row|Rige) 1, (kolom|column) 1:/ })
  for (const [y, x] of WIN) {
    await user.click(cell(y, x))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5))
    })
  }
}

const going = (own: readonly string[] = ['NLD']) =>
  fakeWorld({ world: worldWith(own), token: getToken() })

describe('the question after a win', () => {
  it('names the country, says so and keeps the focus on a button', async () => {
    const fake = going()
    const { user } = await page(fake)
    await winBelgium(user)
    expect(
      await screen.findByRole('heading', { name: 'Maak België je schildknaap?' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Een schildknaap helpt je in een potje tegen een botland.'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Maak schildknaap' }))
    expect(await screen.findByText('België is je schildknaap.')).toHaveAttribute('role', 'status')
    expect(fake.calls).toContain('name:BEL')
    expect(fake.world().squires).toEqual(['BEL'])
    expect(screen.queryByRole('button', { name: 'Maak schildknaap' })).toBeNull()
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Terug naar de kaart' })).toHaveFocus()
    })
    await user.click(screen.getByRole('button', { name: 'Terug naar de kaart' }))
    await user.click(land('BEL'))
    expect(within(card()).getByText('België is je schildknaap.')).toBeInTheDocument()
  })

  it('does nothing with Nu niet, and does not ask again after looking back', async () => {
    const fake = going()
    const { user } = await page(fake)
    await winBelgium(user)
    await user.click(await screen.findByRole('button', { name: 'Nu niet' }))
    expect(screen.queryByRole('heading', { name: /schildknaap/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Terug naar de kaart' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Kijk terug' }))
    await user.click(await screen.findByRole('button', { name: /Sluiten|Terug/ }))
    expect(screen.queryByRole('button', { name: 'Maak schildknaap' })).toBeNull()
    expect(fake.calls).not.toContain('name:BEL')
  })

  it('says a failed call with Probeer opnieuw, and does nothing else', async () => {
    const fake = going()
    const { user } = await page(fake)
    await winBelgium(user)
    fake.failNext('nameSquire', 'network')
    await user.click(await screen.findByRole('button', { name: 'Maak schildknaap' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Dat lukte niet.')
    expect(fake.world().squires ?? []).toEqual([])
    const again = screen.getByRole('button', { name: 'Probeer opnieuw' })
    expect(again).toHaveFocus()
    await user.click(again)
    expect(await screen.findByText('België is je schildknaap.')).toBeInTheDocument()
  })

  it('takes a squire already, after a lost answer, as done', async () => {
    const fake = going()
    const { user } = await page(fake)
    await winBelgium(user)
    fake.failNext('nameSquire', 'already')
    await user.click(await screen.findByRole('button', { name: 'Maak schildknaap' }))
    expect(await screen.findByText('België is je schildknaap.')).toHaveAttribute('role', 'status')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('can be done from the card later', async () => {
    const fake = going(['NLD', 'BEL'])
    const { user } = await page(fake)
    await user.click(land('BEL'))
    await user.click(within(card()).getByRole('button', { name: 'Maak schildknaap' }))
    expect(await within(card()).findByText('België is je schildknaap.')).toBeInTheDocument()
    expect(fake.world().squires).toEqual(['BEL'])
    expect(squireDots()).toEqual(['BEL'])
  })

  it.each([
    { language: 'en', ask: 'Make Belgium your squire?', yes: 'Make squire', no: 'Not now' },
    {
      language: 'fy',
      ask: 'België dyn skyldknaap meitsje?',
      yes: 'Meitsje skyldknaap',
      no: 'No net',
    },
  ] as const)('is asked in $language', async ({ language, ask, yes, no }) => {
    act(() => {
      setLanguage(language)
    })
    const { user, container } = await page(going())
    await winBelgium(user)
    expect(await screen.findByRole('heading', { name: ask })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: no })).toBeInTheDocument()
    expect(dutchLeaks(language, container)).toEqual([])
    await user.click(screen.getByRole('button', { name: yes }))
    await screen.findByRole('button', { name: /Terug naar|Back to|Werom/ })
    expect(dutchLeaks(language, container)).toEqual([])
  })
})

describe('the end of a world a bot country won', () => {
  it('says that your countries are its squires now', async () => {
    const fake = fakeWorld({ world: worldWith(['NLD'], { lives: 1 }), token: getToken() })
    const { user } = await page(
      fake,
      thinks([
        [7, 1],
        [7, 2],
        [7, 3],
        [7, 4],
        [7, 5],
      ]),
    )
    await user.click(land('BEL'))
    await user.click(screen.getByRole('button', { name: 'Val België aan' }))
    await screen.findByRole('button', { name: /^Rij 1, kolom 1:/ })
    for (const [y, x] of [
      [1, 1],
      [1, 3],
      [1, 5],
      [3, 1],
      [3, 3],
    ] as const) {
      await user.click(cell(y, x))
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 5))
      })
    }
    expect(
      await screen.findByText('Al je landen worden schildknapen van België.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Maak schildknaap' })).toBeNull()
  })
})
