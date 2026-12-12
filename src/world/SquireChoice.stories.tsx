import type { Meta, StoryObj } from '@storybook/react-vite'
import { useEffect } from 'react'
import type { ReactNode } from 'react'
import type { World } from '../../shared/world/rules.ts'
import { worldWith } from './testApi.ts'
import { WorldScreen } from './WorldScreen.tsx'

/**
 * Choosing a schildknaap (squire) for an attack (issue #200): the row on the card of a country you
 * can attack and the sheet behind "Wissel". Use the toolbar's Thema, Licht of donker and Taal, and
 * the viewport for a phone. The stories press the buttons the way a player does.
 */
const meta = {
  title: 'Onderdelen/Wereld schildknaap kiezen',
  component: WorldScreen,
  parameters: { layout: 'fullscreen' },
  args: { onClose: () => undefined },
} satisfies Meta<typeof WorldScreen>

export default meta
type Story = StoryObj<typeof meta>

/** Presses what each of `find` gives, one after the other, the moment it is there. */
function Pressing({ find, children }: { find: readonly string[]; children: ReactNode }) {
  useEffect(() => {
    const left = [...find]
    const press = () => {
      const [next] = left
      const target = next === undefined ? null : document.querySelector(next)
      if (!target || (target instanceof HTMLButtonElement && target.disabled)) return
      left.shift()
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    }
    const timer = window.setInterval(press, 100)
    return () => {
      window.clearInterval(timer)
    }
  }, [find])
  return <>{children}</>
}

const pressing = (...find: string[]): Story['decorators'] => [
  (Story) => (
    <Pressing find={find}>
      <Story />
    </Pressing>
  ),
]

const target = (code: string) => `path.world-target[data-code="${code}"]`
const phone = { viewport: { value: 'phone', isRotated: false } }

/** You began in the Netherlands, and `own` are yours too, `squires` your squires. */
function europe(squires: readonly string[], own: readonly string[] = ['BEL', 'DEU', 'AUT']): World {
  const world = worldWith(['NLD', ...own])
  return {
    ...world,
    squires,
    // France holds Luxembourg, which makes it France's squire.
    owners: { ...world.owners, LUX: { kind: 'bot', country: 'FRA' } },
  }
}

const playing = (world: World) =>
  ({
    mode: 'play',
    world,
    me: '1',
    onAttack: () => undefined,
    onName: () => undefined,
  }) as const

/** No squire of yours: how to get one, and the attack goes alone. */
export const NoSquire: Story = {
  args: playing(europe([])),
  decorators: pressing(target('FRA')),
}

/** One squire: it goes with you. France has one too, which its own line on the card names. */
export const OneSquire: Story = {
  args: playing(europe(['BEL'])),
  decorators: pressing(target('FRA')),
}

/** More than one: the strongest is chosen. */
export const ManySquires: Story = {
  args: playing(europe(['BEL', 'DEU', 'AUT'])),
  decorators: pressing(target('FRA')),
}

export const ManySquiresPhone: Story = { ...ManySquires, globals: phone }

/** France has two squires: the card says which of them helps it. */
export const TwoAgainst: Story = {
  args: playing(
    (() => {
      const world = europe(['BEL'])
      return { ...world, owners: { ...world.owners, CHE: { kind: 'bot', country: 'FRA' } } }
    })(),
  ),
  decorators: pressing(target('FRA')),
}

/** "Niemand" chosen: the row says you attack without a squire. */
export const Alone: Story = {
  args: playing(europe(['BEL', 'DEU'])),
  decorators: pressing(
    target('FRA'),
    '.world-choice-change',
    '.world-choice-options [role="radio"]:last-child',
  ),
}

/** "Wissel": the radio group, and the other countries you can name. */
export const Sheet: Story = {
  args: playing(europe(['BEL', 'DEU'])),
  decorators: pressing(target('FRA'), '.world-choice-change'),
}

export const SheetPhone: Story = { ...Sheet, globals: phone }

/** Naming from the sheet didn't work: said in words, with "Probeer opnieuw". */
export const NamingFailed: Story = {
  args: { ...playing(europe(['BEL'])), naming: new Map([['DEU', 'failed']]) },
  decorators: pressing(target('FRA'), '.world-choice-change'),
}

/** Long names wrap, on the card. */
export const LongName: Story = {
  args: playing(europe(['BIH'], ['BEL', 'DEU', 'BIH'])),
  decorators: pressing(target('FRA')),
  globals: phone,
}

/** The longest name, on the map of Asia, in the sheet. */
export const LongNameAsia: Story = {
  args: {
    ...playing({ ...worldWith(['PAK', 'ARE', 'OMN'], { mapId: 'asia' }), squires: ['ARE'] }),
    mapId: 'asia',
  },
  decorators: pressing(target('IND'), '.world-choice-change'),
  globals: phone,
}

/** Against another player: the squires stay home. */
export const AgainstAPlayer: Story = {
  args: playing(
    (() => {
      const world = europe(['BEL'])
      return {
        ...world,
        players: [
          ...world.players,
          { id: '2', shape: 'circle', name: 'Sanne', country: 'FRA', lives: 3 },
        ],
        owners: { ...world.owners, FRA: { kind: 'player', id: '2' } },
      }
    })(),
  ),
  decorators: pressing(target('FRA')),
}

/** The world refused the squire: somebody else took it just now. */
export const Refused: Story = {
  args: { ...playing(europe(['BEL'])), refusedHelp: 'FRA' },
}
