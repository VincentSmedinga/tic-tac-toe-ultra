import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { World } from '../../shared/world/rules.ts'
import type { MapId } from '../../shared/world/maps.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import { getToken } from '../online/identity.ts'
import { realGeometry } from './testMap.ts'
import { fakeWorld, viewOf, WORLD_ID, worldWith } from './testApi.ts'
import type { FakeWorld } from './testApi.ts'
import { WorldPage } from './WorldPage.tsx'
import { WorldScreen } from './WorldScreen.tsx'
import type { WorldScreenProps } from './WorldScreen.tsx'

const load = vi.fn((id: MapId) => Promise.resolve(realGeometry(id)))

/**
 * You began in the Netherlands and have Belgium (easy), Germany (hard) and Austria (medium), and
 * the countries of `squires` are your squires. France holds Luxembourg, which makes it its squire.
 */
function europe(squires: readonly string[] = ['BEL', 'DEU']): World {
  const world = worldWith(['NLD', 'BEL', 'DEU', 'AUT'])
  return {
    ...world,
    squires,
    owners: { ...world.owners, LUX: { kind: 'bot', country: 'FRA' } },
  }
}

/** You began in Japan and have South Korea (medium), your squire. China holds Taiwan. */
function asia(): World {
  const world = worldWith(['JPN', 'KOR'], { mapId: 'asia' })
  return {
    ...world,
    squires: ['KOR'],
    owners: { ...world.owners, TWN: { kind: 'bot', country: 'CHN' } },
  }
}

function playing(extra: Partial<Extract<WorldScreenProps, { mode: 'play' }>> = {}) {
  return {
    mode: 'play',
    world: europe(),
    me: '1',
    load: () => load(extra.mapId ?? 'europe'),
    onClose: vi.fn(),
    onAttack: vi.fn(),
    onName: vi.fn(() => Promise.resolve(true)),
    ...extra,
  } satisfies WorldScreenProps
}

const theMap = () => document.querySelector('svg.world-map')

async function shown(props: WorldScreenProps) {
  const user = userEvent.setup()
  const view = render(<WorldScreen {...props} />)
  await waitFor(() => {
    expect(theMap()).not.toBeNull()
  })
  return { user, ...view }
}

function land(code: string): Element {
  const found = document.querySelector(`path.world-land[data-code="${code}"]`)
  if (!found) throw new Error(`no land for ${code}`)
  return found
}

const card = () =>
  within(screen.getByRole('region', { name: /Gekozen land|Chosen country|Keazen/ }))
const sheet = () =>
  within(screen.getByRole('dialog', { name: /Wie gaat er mee|Who comes|Wa giet/ }))
const radios = () =>
  sheet()
    .getAllByRole('radio')
    .map((radio) => radio.textContent)

describe('who goes with you, on the card', () => {
  it('has your strongest squire chosen, so one tap attacks with it', async () => {
    const props = playing()
    const { user } = await shown(props)
    await user.click(land('FRA'))
    expect(card().getByText('Jij valt aan met je schildknaap')).toBeVisible()
    expect(card().getByText('Duitsland · Moeilijk')).toBeVisible()
    expect(card().getByText('Luxemburg helpt Frankrijk.')).toBeVisible()
    await user.click(card().getByRole('button', { name: 'Val Frankrijk aan' }))
    expect(props.onAttack).toHaveBeenCalledExactlyOnceWith('FRA', 'DEU')
  })

  it('says who helps when you attack the squire itself', async () => {
    const world = europe()
    // Germany is France's: France helps nobody else when its squire is attacked.
    const { user } = await shown(
      playing({
        world: { ...world, owners: { ...world.owners, DEU: { kind: 'bot', country: 'FRA' } } },
      }),
    )
    await user.click(land('LUX'))
    expect(card().getByText('Luxemburg helpt Frankrijk.')).toBeVisible()
  })

  it('takes the strongest squire from Lijst too', async () => {
    const props = playing()
    const { user } = await shown(props)
    await user.click(screen.getByRole('button', { name: 'Lijst' }))
    await user.click(screen.getByRole('button', { name: 'Val Frankrijk aan' }))
    expect(props.onAttack).toHaveBeenCalledExactlyOnceWith('FRA', 'DEU')
  })

  it('says how to get one when you have none, and attacks alone', async () => {
    const props = playing({ world: europe([]) })
    const { user } = await shown(props)
    await user.click(land('FRA'))
    expect(
      card().getByText(
        'Je hebt nog geen schildknaap. Maak er een van een land dat je hebt veroverd.',
      ),
    ).toBeVisible()
    expect(card().queryByRole('button', { name: 'Wissel' })).toBeNull()
    await user.click(card().getByRole('button', { name: 'Val Frankrijk aan' }))
    expect(props.onAttack).toHaveBeenCalledExactlyOnceWith('FRA')
  })

  it('says squires do not play against a player, and sends none', async () => {
    const world = europe()
    const props = playing({
      world: {
        ...world,
        players: [
          ...world.players,
          { id: '2', shape: 'circle', name: 'Sanne', country: 'FRA', lives: 3 },
        ],
        owners: { ...world.owners, FRA: { kind: 'player', id: '2' } },
      },
    })
    const { user } = await shown(props)
    await user.click(land('FRA'))
    expect(card().getByText('Schildknapen doen niet mee.')).toBeVisible()
    expect(card().queryByRole('button', { name: 'Wissel' })).toBeNull()
    await user.click(card().getByRole('button', { name: 'Val Frankrijk aan' }))
    expect(props.onAttack).toHaveBeenCalledExactlyOnceWith('FRA')
  })
})

describe('the sheet of "Wissel"', () => {
  async function opened(props = playing()) {
    const view = await shown(props)
    await view.user.click(land('FRA'))
    await view.user.click(card().getByRole('button', { name: 'Wissel' }))
    return { ...view, props }
  }

  it('is a radio group with the strongest first and "Niemand" last, and takes the focus', async () => {
    await opened()
    expect(sheet().getByRole('radiogroup', { name: 'Wie gaat er mee?' })).toBeVisible()
    expect(radios()).toEqual(['DuitslandMoeilijk', 'BelgiëMakkelijk', 'NiemandJe valt alleen aan'])
    const strongest = sheet().getByRole('radio', { name: /^Duitsland/ })
    expect(strongest).toHaveAttribute('aria-checked', 'true')
    expect(strongest).toHaveFocus()
    // Your other countries, but the one you began in.
    expect(sheet().getByRole('button', { name: 'Maak schildknaap van Oostenrijk' })).toBeVisible()
    expect(sheet().queryByRole('button', { name: /van Nederland/ })).toBeNull()
  })

  it('moves with the arrows, chooses with Enter and gives the focus back', async () => {
    const { user, props } = await opened()
    await user.keyboard('{ArrowDown}')
    const belgium = sheet().getByRole('radio', { name: /^België/ })
    expect(belgium).toHaveFocus()
    expect(belgium).toHaveAttribute('aria-checked', 'true')
    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(sheet().getByRole('radio', { name: /^Niemand/ })).toHaveFocus()
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(screen.queryByRole('dialog', { name: 'Wie gaat er mee?' })).toBeNull()
    expect(card().getByText('België · Makkelijk')).toBeVisible()
    expect(card().getByRole('button', { name: 'Wissel' })).toHaveFocus()
    await user.click(card().getByRole('button', { name: 'Val Frankrijk aan' }))
    expect(props.onAttack).toHaveBeenCalledExactlyOnceWith('FRA', 'BEL')
  })

  it('changes nothing with Escape, which closes only the sheet', async () => {
    const { user, props } = await opened()
    await user.keyboard('{ArrowDown}{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Wie gaat er mee?' })).toBeNull()
    expect(card().getByText('Duitsland · Moeilijk')).toBeVisible()
    expect(card().getByRole('button', { name: 'Wissel' })).toHaveFocus()
    expect(props.onClose).not.toHaveBeenCalled()
  })

  it('lets you attack alone, for this card only', async () => {
    const { user, props } = await opened()
    await user.click(sheet().getByRole('radio', { name: /^Niemand/ }))
    expect(card().getByText('Jij valt aan zonder schildknaap')).toBeVisible()
    await user.click(card().getByRole('button', { name: 'Val Frankrijk aan' }))
    expect(props.onAttack).toHaveBeenLastCalledWith('FRA')
    // Another card and back: the choice is forgotten.
    await user.click(land('DNK'))
    await user.click(land('FRA'))
    expect(card().getByText('Duitsland · Moeilijk')).toBeVisible()
  })

  it('names a country from the sheet, which then takes the focus in the group', async () => {
    const { user, props, rerender } = await opened()
    await user.click(sheet().getByRole('button', { name: 'Maak schildknaap van Oostenrijk' }))
    expect(props.onName).toHaveBeenCalledExactlyOnceWith('AUT')
    // The world answers with the new squire.
    rerender(<WorldScreen {...props} world={europe(['BEL', 'DEU', 'AUT'])} />)
    const austria = sheet().getByRole('radio', { name: /^Oostenrijk/ })
    expect(austria).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(card().getByText('Oostenrijk · Gemiddeld')).toBeVisible()
  })

  it('says when naming failed, and tries again', async () => {
    const onName = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const { user } = await opened(playing({ onName }))
    await user.click(sheet().getByRole('button', { name: 'Maak schildknaap van Oostenrijk' }))
    expect(await sheet().findByRole('alert')).toHaveTextContent('Dat is niet gelukt.')
    await user.click(sheet().getByRole('button', { name: 'Probeer opnieuw' }))
    expect(onName).toHaveBeenCalledTimes(2)
    await waitFor(() => {
      expect(sheet().queryByRole('alert')).toBeNull()
    })
  })
})

describe.each([
  {
    language: 'en' as const,
    with: 'You attack with your squire',
    change: 'Change',
    duel: 'Squires don’t play.',
    none: 'You have no squire yet. Make one of a country you have conquered.',
    nobody: /^Nobody/,
    europe: {
      attack: 'Germany · Hard',
      help: 'Luxembourg helps France.',
      title: 'Who comes along?',
    },
    asia: { attack: 'South Korea · Medium', help: 'Taiwan helps China.' },
  },
  {
    language: 'fy' as const,
    with: 'Do falst oan mei dyn skyldknaap',
    change: 'Wikselje',
    duel: 'Skyldknapen dogge net mei.',
    none: 'Do hast noch gjin skyldknaap. Meitsje ien fan in lân datst ferovere hast.',
    nobody: /^Nimmen/,
    europe: {
      attack: 'Dútslân · Dreech',
      help: 'Luxemburch helpt Frankryk.',
      title: 'Wa giet der mei?',
    },
    asia: { attack: 'Súd-Korea · Gemiddeld', help: 'Taiwan helpt Sina.' },
  },
])('the squires in $language', (texts) => {
  beforeEach(() => {
    setLanguage(texts.language)
  })
  afterEach(() => {
    setLanguage('nl')
  })

  it('are chosen on the card and in the sheet, on the map of Europe', async () => {
    const { user } = await shown(playing())
    await user.click(land('FRA'))
    expect(card().getByText(texts.with)).toBeVisible()
    expect(card().getByText(texts.europe.attack)).toBeVisible()
    expect(card().getByText(texts.europe.help)).toBeVisible()
    await user.click(card().getByRole('button', { name: texts.change }))
    expect(screen.getByRole('dialog', { name: texts.europe.title })).toBeVisible()
    expect(sheet().getByRole('radio', { name: texts.nobody })).toBeVisible()
    expect(dutchLeaks(texts.language)).toEqual([])
  })

  it('are chosen on the map of Asia', async () => {
    const { user } = await shown(playing({ world: asia(), mapId: 'asia' }))
    await user.click(land('CHN'))
    expect(card().getByText(texts.asia.attack)).toBeVisible()
    expect(card().getByText(texts.asia.help)).toBeVisible()
    expect(dutchLeaks(texts.language)).toEqual([])
  })

  it('say that there are none, and that they do not play against a player', async () => {
    const world = europe([])
    const { user } = await shown(
      playing({
        world: {
          ...world,
          players: [
            ...world.players,
            { id: '2', shape: 'circle', name: 'Sanne', country: 'DNK', lives: 3 },
          ],
          owners: { ...world.owners, DNK: { kind: 'player', id: '2' } },
        },
      }),
    )
    await user.click(land('FRA'))
    expect(card().getByText(texts.none)).toBeVisible()
    await user.click(land('DNK'))
    expect(card().getByText(texts.duel)).toBeVisible()
    expect(dutchLeaks(texts.language)).toEqual([])
  })
})

/** The page of this world, played against the real `WorldSession`. */
async function page(fake: FakeWorld) {
  const user = userEvent.setup()
  render(
    <WorldPage
      id={WORLD_ID}
      api={fake.api}
      think={() => new Promise(() => undefined)}
      pause={() => 0}
      load={load}
    />,
  )
  await waitFor(() => {
    expect(theMap()).not.toBeNull()
  })
  return user
}

const going = (world: World = europe()) => fakeWorld({ world, token: getToken() })

/** What the world answered to the first attack. */
async function answered(spy: { mock: { results: { value: unknown }[] } }) {
  let answer: unknown
  await act(async () => {
    answer = await spy.mock.results[0]?.value
  })
  return answer
}

describe('the attack the page asks for', () => {
  it('takes the strongest squire, which the world answers as the helper', async () => {
    const fake = going()
    const spy = vi.spyOn(fake.api, 'attack')
    const user = await page(fake)
    await user.click(land('FRA'))
    await user.click(card().getByRole('button', { name: 'Val Frankrijk aan' }))
    expect(spy).toHaveBeenCalledExactlyOnceWith(WORLD_ID, getToken(), 'FRA', 'DEU')
    expect(await answered(spy)).toMatchObject({
      ok: true,
      value: { helpers: { attacker: { country: 'DEU' }, defender: { country: 'LUX' } } },
    })
    expect(await screen.findByRole('group', { name: 'Jij + Duitsland' })).toBeVisible()
  })

  it('sends null for "Niemand", so the defender still has its helper', async () => {
    const fake = going()
    const spy = vi.spyOn(fake.api, 'attack')
    const user = await page(fake)
    await user.click(land('FRA'))
    await user.click(card().getByRole('button', { name: 'Wissel' }))
    await user.click(sheet().getByRole('radio', { name: /^Niemand/ }))
    await user.click(card().getByRole('button', { name: 'Val Frankrijk aan' }))
    expect(spy).toHaveBeenCalledExactlyOnceWith(WORLD_ID, getToken(), 'FRA', null)
    expect(await answered(spy)).toMatchObject({
      ok: true,
      value: { helpers: { attacker: null, defender: { country: 'LUX' } } },
    })
  })

  it('names a country through the world and offers it at once', async () => {
    const fake = going(europe(['BEL']))
    const user = await page(fake)
    await user.click(land('FRA'))
    await user.click(card().getByRole('button', { name: 'Wissel' }))
    await user.click(sheet().getByRole('button', { name: 'Maak schildknaap van Duitsland' }))
    await waitFor(() => {
      expect(sheet().getByRole('radio', { name: /^Duitsland/ })).toHaveFocus()
    })
    expect(fake.world().squires).toEqual(['BEL', 'DEU'])
  })

  it('says a refused squire on the card and loads the choice again', async () => {
    // The page is told of a squire the world no longer has, as when somebody took it just now.
    const fake = going(europe(['BEL']))
    const get = fake.api.getWorld
    vi.spyOn(fake.api, 'getWorld').mockImplementationOnce(async (id, token) => {
      await get(id, token)
      return { ok: true, value: { ...viewOf(europe()), id } }
    })
    const user = await page(fake)
    await user.click(land('FRA'))
    expect(card().getByText('Duitsland · Moeilijk')).toBeVisible()
    await user.click(card().getByRole('button', { name: 'Val Frankrijk aan' }))
    expect(await card().findByRole('alert')).toHaveTextContent(
      'Dat ging niet: die schildknaap kan niet meer mee.',
    )
    expect(await card().findByText('België · Makkelijk')).toBeVisible()
    expect(fake.calls.filter((call) => call === 'getWorld')).toHaveLength(2)
    // Putting the card away puts the refusal away too.
    await user.click(card().getByRole('button', { name: 'Sluit het kaartje' }))
    await user.click(land('FRA'))
    expect(card().queryByRole('alert')).toBeNull()
  })
})
