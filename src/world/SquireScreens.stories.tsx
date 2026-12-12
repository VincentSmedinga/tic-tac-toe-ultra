import type { Meta, StoryObj } from '@storybook/react-vite'
import { useEffect } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import type { MapId } from '../../shared/world/maps.ts'
import type { Owner, World } from '../../shared/world/rules.ts'
import { Screen } from '../styleguide/Screen.tsx'
import { BattleEnd } from './Battle.tsx'
import { worldOf } from './model.ts'
import { ME, sampleWorld } from './sample.ts'
import { SquireQuestion } from './SquireQuestion.tsx'
import { afterBattle, SANNE, togetherView, YOU } from './testApi.ts'
import { WorldScreen } from './WorldScreen.tsx'
import type { Naming } from './useNaming.ts'
import './Battle.css'

/**
 * Who is whose squire (schildknaap, issue #199): the dots and the dashed line on the map, what the
 * card and Lijst say, the question after a won battle and the end of a world a bot country won. Use
 * the toolbar's Thema, Licht of donker and Taal, and the viewport for a phone.
 */
const meta = {
  title: 'Onderdelen/Wereld schildknapen',
  parameters: { layout: 'fullscreen' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

const phone = { viewport: { value: 'phone', isRotated: false } }

const mine: Owner = { kind: 'player', id: ME }
const bot = (country: string): Owner => ({ kind: 'bot', country })

function withOwners(
  world: World,
  owners: Record<string, Owner>,
  squires: readonly string[] = [],
): World {
  return { ...world, owners: { ...world.owners, ...owners }, squires }
}

/** Belgium is your squire, and France has taken Poland and Czechia. */
const europe = () =>
  withOwners(sampleWorld(['BEL', 'DEU']), { POL: bot('FRA'), CZE: bot('FRA') }, ['BEL'])

/** Long names: Bosnia and Herzegovina is yours as a squire, on the map of Europe. */
const longEurope = () => withOwners(sampleWorld(['BEL', 'DEU']), { BIH: mine, HRV: mine }, ['BIH'])

/** In Asia you have the United Arab Emirates as a squire, and China has taken Mongolia. */
const asia = () =>
  withOwners(sampleWorld([], 0, 'JPN', 'asia'), { ARE: mine, KOR: mine, MNG: bot('CHN') }, ['ARE'])

/** Presses what each of `find` gives, one after the other, the moment it is there. */
function Pressing({ find, children }: { find: readonly string[]; children: ReactNode }) {
  const wanted = find.join('|')
  useEffect(() => {
    const left = wanted.split('|')
    const press = () => {
      const next = left[0]
      if (next === undefined) return true
      const target = document.querySelector(next)
      if (!target || (target instanceof HTMLButtonElement && target.disabled)) return false
      left.shift()
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      return left.length === 0
    }
    if (press()) return
    const timer = window.setInterval(() => {
      if (press()) window.clearInterval(timer)
    }, 200)
    return () => {
      window.clearInterval(timer)
    }
  }, [wanted])
  return <>{children}</>
}

const land = (code: string) => `path.world-land[data-code="${code}"]`

function Kaart({
  world,
  choose = [],
  mapId = 'europe',
  me = ME,
  naming,
}: {
  world: World
  /** What is pressed, in order. */
  choose?: readonly string[]
  mapId?: MapId
  me?: string
  naming?: ReadonlyMap<string, Naming>
}) {
  return (
    <Pressing find={choose}>
      <WorldScreen
        mode="play"
        world={world}
        me={me}
        mapId={mapId}
        {...(naming ? { naming } : {})}
        onName={() => undefined}
        onClose={() => undefined}
        onAttack={() => undefined}
      />
    </Pressing>
  )
}

export const NoSquire: Story = {
  name: 'Nog geen schildknaap',
  globals: phone,
  render: () => <Kaart world={sampleWorld(['BEL', 'DEU'])} choose={[land('BEL')]} />,
}

export const Yours: Story = {
  name: 'Jouw schildknaap gekozen, telefoon',
  globals: phone,
  render: () => <Kaart world={europe()} choose={[land('BEL')]} />,
}

export const BotLeader: Story = {
  name: 'Een land met schildknapen gekozen',
  render: () => <Kaart world={europe()} choose={[land('FRA')]} />,
}

export const SquireOfAnother: Story = {
  name: 'Schildknaap van een ander',
  globals: phone,
  render: () => <Kaart world={europe()} choose={[land('POL')]} />,
}

export const Named: Story = {
  name: 'Op de kaart noemen: gelukt',
  globals: phone,
  render: () => (
    <Kaart
      world={sampleWorld(['BEL', 'DEU'])}
      choose={[land('BEL')]}
      naming={new Map([['BEL', 'done']])}
    />
  ),
}

export const Failed: Story = {
  name: 'Op de kaart noemen: mislukt',
  globals: phone,
  render: () => (
    <Kaart
      world={sampleWorld(['BEL', 'DEU'])}
      choose={[land('BEL')]}
      naming={new Map([['BEL', 'failed']])}
    />
  ),
}

export const List: Story = {
  name: 'Lijst',
  globals: phone,
  render: () => <Kaart world={europe()} choose={['.world-list-button']} />,
}

export const ListFailed: Story = {
  name: 'Lijst: noemen mislukt',
  globals: phone,
  render: () => (
    <Kaart world={europe()} choose={['.world-list-button']} naming={new Map([['DEU', 'failed']])} />
  ),
}

export const ListOfOthers: Story = {
  name: 'Lijst: schildknapen die je niet kunt aanvallen',
  globals: phone,
  render: () => (
    <Kaart
      world={withOwners(sampleWorld([]), { PRT: bot('ESP'), ITA: bot('ESP') })}
      choose={['.world-list-button']}
    />
  ),
}

export const LongNames: Story = {
  name: 'Lange namen, telefoon',
  globals: phone,
  render: () => <Kaart world={longEurope()} choose={[land('BIH')]} />,
}

export const Asia: Story = {
  name: 'Azië: jouw schildknaap met een lange naam',
  globals: phone,
  render: () => <Kaart world={asia()} mapId="asia" choose={[land('ARE')]} />,
}

export const AsiaDark: Story = {
  name: 'Azië, donker: schildknaap van een botland',
  globals: { scheme: 'dark' },
  render: () => <Kaart world={asia()} mapId="asia" choose={[land('CHN')]} />,
}

export const Together: Story = {
  name: 'Samen: de schildknaap van een ander',
  globals: phone,
  render: () => {
    const view = togetherView()
    const sanne: Owner = { kind: 'player', id: SANNE }
    const world = worldOf({ ...view, owners: { ...view.owners, POL: sanne }, squires: ['POL'] })
    return <Kaart world={world} me={YOU} choose={[land('POL')]} />
  },
}

/* ------------------------------------------------------------------ after a won battle */

function Result(props: Partial<ComponentProps<typeof SquireQuestion>>) {
  const answer = {
    gameId: 'game00000000001',
    world: afterBattle('attacker', 'FRA', ['NLD', 'BEL']),
  }
  return (
    <Screen>
      <section className="game">
        <BattleEnd
          view={answer.world}
          attack={{
            id: 'attack000000001',
            country: 'FRA',
            defender: { country: 'FRA', level: 'hard', character: 'wild' },
            shapes: ['cross', 'circle'],
          }}
          saved={{ kind: 'done', answer }}
          question={(onAnswered) => (
            <SquireQuestion
              country="FRA"
              shape="cross"
              declined={false}
              onName={() => undefined}
              onDecline={() => undefined}
              onAnswered={onAnswered}
              {...props}
            />
          )}
          onRetry={() => undefined}
          onBack={() => undefined}
          onAgain={() => undefined}
          onReplay={() => undefined}
        />
      </section>
    </Screen>
  )
}

export const Question: Story = {
  name: 'Na een winst: de vraag',
  globals: phone,
  render: () => <Result />,
}

export const QuestionFailed: Story = {
  name: 'Na een winst: noemen mislukt',
  globals: phone,
  render: () => <Result naming="failed" />,
}

export const QuestionDone: Story = {
  name: 'Na een winst: genoemd',
  globals: phone,
  render: () => <Result naming="done" />,
}

export const BotWon: Story = {
  name: 'Een botland wint de wereld: jouw landen worden zijn schildknapen',
  globals: phone,
  render: () => {
    const view = afterBattle('defender', 'FRA', ['NLD', 'BEL'], { lives: 1 })
    return (
      <Screen>
        <section className="game">
          <BattleEnd
            view={view}
            attack={{
              id: 'attack000000001',
              country: 'FRA',
              defender: { country: 'FRA', level: 'hard', character: 'wild' },
              shapes: ['cross', 'circle'],
            }}
            saved={{ kind: 'done', answer: { gameId: 'game00000000001', world: view } }}
            onRetry={() => undefined}
            onBack={() => undefined}
            onAgain={() => undefined}
            onReplay={() => undefined}
          />
        </section>
      </Screen>
    )
  },
}
