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

/** You began in Japan and have South Korea (medium) and the Philippines. China holds Taiwan. */
function asia(squires: readonly string[] = ['KOR']): World {
  const world = worldWith(['JPN', 'KOR', 'PHL'], { mapId: 'asia' })
  return {
    ...world,
    squires,
    owners: { ...world.owners, TWN: { kind: 'bot', country: 'CHN' } },
  }
}

/** The same world with one country more that the bot of `leader` holds, so its squire too. */
function held(world: World, country: string, leader: string): World {
  return { ...world, owners: { ...world.owners, [country]: { kind: 'bot', country: leader } } }
}

function playing(extra: Partial<Extract<WorldScreenProps, { mode: 'play' }>> = {}) {
  return {
    mode: 'play',
    world: europe(),
    me: '1',
    load: () => load(extra.mapId ?? 'europe'),
    onClose: vi.fn(),
    onAttack: vi.fn(),
    onName: vi.fn(),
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
    await user.click(card().getByRole('button', { name: 'Val Frankrijk aan' }))
    expect(props.onAttack).toHaveBeenCalledExactlyOnceWith('FRA', 'DEU')
  })

  it('names the only squire of a bot country once', async () => {
    const { user } = await shown(playing())
    await user.click(land('FRA'))
    expect(card().getByText('Frankrijk heeft een schildknaap: Luxemburg.')).toBeVisible()
    expect(card().queryByText('Luxemburg helpt Frankrijk.')).toBeNull()
  })

  it('says which of the squires of a bot country helps it', async () => {
    const { user } = await shown(playing({ world: held(europe(), 'CHE', 'FRA') }))
    await user.click(land('FRA'))
    // Both are easy: the lower code goes.
    expect(card().getByText('Zwitserland helpt Frankrijk.')).toBeVisible()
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

  it('says when naming failed, and asks again', async () => {
    const { user, props, rerender } = await opened()
    const naming = (state: 'busy' | 'failed') => new Map([['AUT', state]])
    rerender(<WorldScreen {...props} naming={naming('failed')} />)
    expect(sheet().getByRole('alert')).toHaveTextContent('Dat lukte niet.')
    await user.click(sheet().getByRole('button', { name: 'Probeer opnieuw' }))
    expect(props.onName).toHaveBeenCalledExactlyOnceWith('AUT')
    // While the world answers, a second tap asks for nothing.
    rerender(<WorldScreen {...props} naming={naming('busy')} />)
    const button = sheet().getByRole('button', { name: 'Maak schildknaap van Oostenrijk' })
    expect(button).toHaveAttribute('aria-disabled', 'true')
    await user.click(button)
    expect(props.onName).toHaveBeenCalledOnce()
  })
})

describe.each([
  {
    language: 'en' as const,
    with: 'You attack with your squire',
    alone: 'You attack without a squire',
    change: 'Change',
    duel: 'Squires don’t play.',
    none: 'You have no squire yet. Make one of a country you have conquered.',
    refused: 'That didn’t work: that squire can’t come along any more.',
    title: 'Who comes along?',
    nobody: /^Nobody/,
    others: 'Your other countries',
    make: /^Make squire of /,
    failed: 'That didn’t work.',
    retry: 'Try again',
    maps: {
      europe: { attack: 'Germany · Hard', help: 'Luxembourg helps France.' },
      asia: { attack: 'South Korea · Medium', help: 'Bhutan helps China.' },
    },
  },
  {
    language: 'fy' as const,
    with: 'Do falst oan mei dyn skyldknaap',
    alone: 'Do falst oan sûnder skyldknaap',
    change: 'Wikselje',
    duel: 'Skyldknapen dogge net mei.',
    none: 'Do hast noch gjin skyldknaap. Meitsje ien fan in lân datst ferovere hast.',
    refused: 'Dat slagge net: dy skyldknaap kin net mear mei.',
    title: 'Wa giet der mei?',
    nobody: /^Nimmen/,
    others: 'Dyn oare lannen',
    make: /^Meitsje skyldknaap fan /,
    failed: 'Dat slagge net.',
    retry: 'Besykje it opnij',
    maps: {
      europe: { attack: 'Dútslân · Dreech', help: 'Luxemburch helpt Frankryk.' },
      asia: { attack: 'Súd-Korea · Gemiddeld', help: 'Bûtan helpt Sina.' },
    },
  },
])('the squires in $language', (texts) => {
  beforeEach(() => {
    setLanguage(texts.language)
  })
  afterEach(() => {
    setLanguage('nl')
  })

  describe.each([
    {
      mapId: 'europe' as const,
      squired: held(europe(), 'MDA', 'FRA'),
      bare: europe([]),
      // The bot country attacked, and a neighbour a second player has.
      target: 'FRA',
      players: 'DNK',
      // A country of yours that can still be named.
      other: 'AUT',
    },
    {
      mapId: 'asia' as const,
      squired: held(asia(), 'BTN', 'CHN'),
      bare: asia([]),
      target: 'CHN',
      players: 'TWN',
      other: 'PHL',
    },
  ])('on the map of $mapId', ({ mapId, squired, bare, target, players, other }) => {
    const on = (extra: Parameters<typeof playing>[0]) => playing({ mapId, ...extra })

    it('are on the card and in the sheet, also when naming fails', async () => {
      const props = on({ world: squired })
      const { user, rerender } = await shown(props)
      await user.click(land(target))
      expect(card().getByText(texts.with)).toBeVisible()
      expect(card().getByText(texts.maps[mapId].attack)).toBeVisible()
      expect(card().getByText(texts.maps[mapId].help)).toBeVisible()
      await user.click(card().getByRole('button', { name: texts.change }))
      expect(screen.getByRole('dialog', { name: texts.title })).toBeVisible()
      expect(sheet().getByRole('heading', { name: texts.others })).toBeVisible()
      expect(sheet().getByRole('button', { name: texts.make })).toBeVisible()
      rerender(<WorldScreen {...props} naming={new Map([[other, 'failed']])} />)
      expect(sheet().getByRole('alert')).toHaveTextContent(texts.failed)
      expect(sheet().getByRole('button', { name: texts.retry })).toBeVisible()
      expect(dutchLeaks(texts.language)).toEqual([])
      await user.click(sheet().getByRole('radio', { name: texts.nobody }))
      expect(card().getByText(texts.alone)).toBeVisible()
      expect(dutchLeaks(texts.language)).toEqual([])
    })

    it('say that there are none, and that a squire was refused', async () => {
      await shown(on({ world: bare, refusedHelp: target }))
      expect(card().getByText(texts.none)).toBeVisible()
      expect(card().getByRole('alert')).toHaveTextContent(texts.refused)
      expect(dutchLeaks(texts.language)).toEqual([])
    })

    it('do not play against a player', async () => {
      const { user } = await shown(
        on({
          world: {
            ...squired,
            players: [
              ...squired.players,
              { id: '2', shape: 'circle', name: 'Sanne', country: players, lives: 3 },
            ],
            owners: { ...squired.owners, [players]: { kind: 'player', id: '2' } },
          },
        }),
      )
      await user.click(land(players))
      expect(card().getByText(texts.duel)).toBeVisible()
      expect(dutchLeaks(texts.language)).toEqual([])
    })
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

  it('says when the world cannot be reached to name a country, and asks again', async () => {
    const fake = going(europe(['BEL']))
    const user = await page(fake)
    fake.failNext('nameSquire', 'network')
    await user.click(land('FRA'))
    await user.click(card().getByRole('button', { name: 'Wissel' }))
    await user.click(sheet().getByRole('button', { name: 'Maak schildknaap van Duitsland' }))
    expect(await sheet().findByRole('alert')).toHaveTextContent('Dat lukte niet.')
    await user.click(sheet().getByRole('button', { name: 'Probeer opnieuw' }))
    await waitFor(() => {
      expect(sheet().getByRole('radio', { name: /^Duitsland/ })).toHaveFocus()
    })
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

  it('says a refused squire on the card after an attack from Lijst too', async () => {
    const fake = going()
    const user = await page(fake)
    fake.failNext('attack', 'helper')
    await user.click(screen.getByRole('button', { name: 'Lijst' }))
    await user.click(screen.getByRole('button', { name: 'Val Frankrijk aan' }))
    expect(await card().findByRole('alert')).toHaveTextContent('Dat ging niet')
    expect(card().getByRole('heading', { name: 'Frankrijk' })).toBeVisible()
  })
})

/**
 * On seven in a row every cell can be filled without a line, in the pattern of the pairs of
 * columns: these cells are yours, the others the bot's.
 */
const DRAW = (() => {
  const mine: [number, number][] = []
  const theirs: [number, number][] = []
  for (let y = 0; y < 7; y += 1) {
    for (let x = 0; x < 7; x += 1) {
      ;((Math.floor(x / 2) + y) % 2 === 0 ? mine : theirs).push([y, x])
    }
  }
  return { mine, theirs }
})()

describe('"Nog een keer" after a draw', () => {
  /** Attacks France alone, though you have a squire, and plays the game to a draw. */
  async function drawn() {
    // A field on which nobody wins, and a France that no squire helps.
    const world = worldWith(['NLD', 'BEL'], { field: { width: 7, height: 7, winLength: 7 } })
    const fake = going({ ...world, squires: ['BEL'] })
    const spy = vi.spyOn(fake.api, 'attack')
    const left = [...DRAW.theirs]
    const user = userEvent.setup()
    render(
      <WorldPage
        id={WORLD_ID}
        api={fake.api}
        think={() => {
          const next = left.shift()
          return Promise.resolve(next ? { y: next[0], x: next[1] } : null)
        }}
        pause={() => 0}
        load={load}
      />,
    )
    await waitFor(() => {
      expect(theMap()).not.toBeNull()
    })
    await user.click(land('FRA'))
    await user.click(card().getByRole('button', { name: 'Wissel' }))
    await user.click(sheet().getByRole('radio', { name: /^Niemand/ }))
    await user.click(card().getByRole('button', { name: 'Val Frankrijk aan' }))
    await screen.findByRole('heading', { name: 'Aanval op Frankrijk' })
    for (const [y, x] of DRAW.mine) {
      if (screen.queryByRole('button', { name: 'Nog een keer' })) break
      await user.click(
        screen.getByRole('button', {
          name: new RegExp(`^Rij ${String(y + 1)}, kolom ${String(x + 1)}:`),
        }),
      )
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 5))
      })
    }
    const again = await screen.findByRole('button', { name: 'Nog een keer' })
    return { fake, spy, user, again }
  }

  it('takes your strongest squire again, whatever you chose before', async () => {
    const { spy, user, again } = await drawn()
    expect(spy).toHaveBeenLastCalledWith(WORLD_ID, getToken(), 'FRA', null)
    await user.click(again)
    expect(spy).toHaveBeenLastCalledWith(WORLD_ID, getToken(), 'FRA', 'BEL')
  })

  it('opens the card that says the squire was refused', async () => {
    const { fake, user, again } = await drawn()
    fake.failNext('attack', 'helper')
    await user.click(again)
    await waitFor(() => {
      expect(theMap()).not.toBeNull()
    })
    expect(await card().findByRole('alert')).toHaveTextContent('Dat ging niet')
    expect(card().getByRole('heading', { name: 'Frankrijk' })).toBeVisible()
  })
})
