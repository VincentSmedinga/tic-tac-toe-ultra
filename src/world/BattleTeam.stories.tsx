import type { Meta, StoryObj } from '@storybook/react-vite'
import { useEffect, useMemo } from 'react'
import { applyMove, createGame, mover } from '../../shared/game/index.ts'
import type { GameState, Move } from '../../shared/game/index.ts'
import type { Attack } from '../../shared/world-protocol.ts'
import type { Thinker } from '../play/think.ts'
import { Screen } from '../styleguide/Screen.tsx'
import { Battle, BattleEnd } from './Battle.tsx'
import { afterBattle, viewOf, worldWith } from './testApi.ts'
import './Battle.css'

/**
 * A battle with schildknapen (squires, issue #198): two sides, each a leader and sometimes a helper
 * that plays the side's shape smaller and dotted. Use the toolbar's Thema, Licht of donker and Taal,
 * and the viewport for a phone; the groups stand left of the field on a wide screen. The battle plays
 * a few rounds by itself when the story opens.
 */
const meta = {
  title: 'Onderdelen/Wereld spelen met schildknapen',
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <Screen>
        <Story />
      </Screen>
    ),
  ],
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

type Cells = readonly (readonly [number, number])[]
type Seat = 'A' | 'A+' | 'D' | 'D+'

const phone = { viewport: { value: 'phone', isRotated: false } }

const helper = (country: string, level: 'easy' | 'medium' | 'hard' = 'medium') => ({
  country,
  level,
  character: 'wild' as const,
})

function team(
  who: { attacker?: string; defender?: string; holder?: string },
  shapes: Attack['shapes'] = ['cross', 'circle'],
): Attack {
  const { attacker, defender, holder = 'FRA' } = who
  return {
    id: 'attack000000001',
    country: holder,
    defender: { country: holder, level: 'hard', character: 'wild' },
    shapes,
    helpers: {
      attacker: attacker ? helper(attacker, 'medium') : null,
      defender: defender ? helper(defender, 'easy') : null,
    },
  }
}

/** Bots that play these cells (row and column from 1) per seat, and nothing after them. */
function scripted(lists: Partial<Record<Seat, Cells>>): Thinker {
  const left = {
    A: [...(lists.A ?? [])],
    'A+': [...(lists['A+'] ?? [])],
    D: [...(lists.D ?? [])],
    'D+': [...(lists['D+'] ?? [])],
  }
  return (state, side) => {
    const seat = mover(state)
    const name: Seat = `${side === state.config.players[0] ? 'A' : 'D'}${seat?.helper ? '+' : ''}`
    const next = left[name].shift()
    return next ? Promise.resolve({ y: next[0] - 1, x: next[1] - 1 }) : new Promise(() => undefined)
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** A battle that plays your cells one after the other as the story opens, as a person would. */
function Played({
  attack,
  mine,
  bots,
  lives = 3,
}: {
  attack: Attack
  mine: Cells
  bots: Partial<Record<Seat, Cells>>
  lives?: number
}) {
  const think = useMemo(() => scripted(bots), [bots])
  useEffect(() => {
    const run = { stopped: false }
    void (async () => {
      for (const [y, x] of mine) {
        await wait(250)
        if (run.stopped) return
        document
          .querySelector<HTMLElement>(`.board [data-index="${((y - 1) * 7 + x - 1).toString()}"]`)
          ?.click()
      }
    })()
    return () => {
      run.stopped = true
    }
  }, [mine])
  return (
    <Battle
      view={viewOf(worldWith(['NLD', 'BEL'], { lives }))}
      attack={attack}
      token="a-token-for-the-story"
      think={think}
      pause={() => 0}
      onAnswer={() => undefined}
      onBack={() => undefined}
      onAgain={() => undefined}
      onStale={() => undefined}
    />
  )
}

const MINE: Cells = [
  [4, 4],
  [4, 3],
  [3, 4],
]

/** What the bots play, per seat: the leader of the other side, and the helpers. */
const BOTS: Partial<Record<Seat, Cells>> = {
  D: [
    [5, 4],
    [5, 3],
    [6, 3],
  ],
  'A+': [
    [4, 5],
    [3, 3],
    [2, 4],
  ],
  'D+': [
    [5, 5],
    [6, 4],
    [2, 2],
  ],
}

const twoAgainstOne = () => <Played attack={team({ attacker: 'BEL' })} mine={MINE} bots={BOTS} />
const oneAgainstTwo = () => <Played attack={team({ defender: 'LUX' })} mine={MINE} bots={BOTS} />
const twoAgainstTwo = () => (
  <Played attack={team({ attacker: 'BEL', defender: 'LUX' })} mine={MINE} bots={BOTS} />
)
/** Other shapes, and names that are long: they wrap in their group and nothing is cut off. */
const longNames = () => (
  <Played
    attack={team({ attacker: 'ARE', defender: 'BIH', holder: 'MKD' }, ['square', 'diamond'])}
    mine={MINE}
    bots={BOTS}
  />
)

/** Your squire (Belgium) plays beside you against France alone: you, France, Belgium, France. */
export const TwoAgainstOne: Story = { name: '2 tegen 1, breed', render: twoAgainstOne }

export const TwoAgainstOnePhone: Story = {
  name: '2 tegen 1, telefoon',
  globals: phone,
  render: twoAgainstOne,
}

/** France has a squire (Luxembourg) and you play alone: you, France, you, Luxembourg. */
export const OneAgainstTwo: Story = { name: '1 tegen 2, breed', render: oneAgainstTwo }

export const OneAgainstTwoPhone: Story = {
  name: '1 tegen 2, telefoon',
  globals: phone,
  render: oneAgainstTwo,
}

/** A squire on each side: you, France, Belgium, Luxembourg. */
export const TwoAgainstTwo: Story = { name: '2 tegen 2, breed', render: twoAgainstTwo }

export const TwoAgainstTwoPhone: Story = {
  name: '2 tegen 2, telefoon',
  globals: phone,
  render: twoAgainstTwo,
}

export const LongNames: Story = { name: 'Lange namen, telefoon', globals: phone, render: longNames }

export const LongNamesWide: Story = { name: 'Lange namen, breed', render: longNames }

/** A finished game: the cells are played by the moves, and the helper makes the fifth of its side. */
function finished(attackers: boolean): GameState {
  let game = createGame({
    width: 7,
    height: 7,
    winLength: 5,
    players: ['cross', 'circle'],
    helpers: ['cross', 'circle'],
  })
  const cells: [Move['player'], boolean, number, number][] = attackers
    ? [
        ['cross', false, 0, 0],
        ['circle', false, 6, 0],
        ['cross', true, 0, 1],
        ['circle', true, 6, 1],
        ['cross', false, 0, 2],
        ['circle', false, 6, 2],
        ['cross', true, 2, 2],
        ['circle', true, 5, 5],
        ['cross', false, 0, 4],
        ['circle', false, 6, 4],
        ['cross', true, 0, 3],
      ]
    : [
        ['cross', false, 0, 0],
        ['circle', false, 6, 0],
        ['cross', true, 0, 2],
        ['circle', true, 6, 1],
        ['cross', false, 0, 4],
        ['circle', false, 6, 2],
        ['cross', true, 2, 2],
        ['circle', true, 5, 5],
        ['cross', false, 2, 0],
        ['circle', false, 6, 4],
        ['cross', true, 2, 4],
        ['circle', true, 6, 3],
      ]
  for (const [player, assist, y, x] of cells) {
    const result = applyMove(game, { player, x, y, ...(assist ? { helper: true as const } : {}) })
    if (!result.ok) throw new Error(`refused ${player} ${x},${y}: ${result.error}`)
    game = result.state
  }
  return game
}

const noop = () => undefined
const attack = team({ attacker: 'BEL', defender: 'LUX' })

function Result({ result, lives = 3 }: { result: 'attacker' | 'defender'; lives?: number }) {
  const world = afterwards(result, lives)
  return (
    <section className="game">
      <BattleEnd
        view={world}
        attack={attack}
        finished={finished(result === 'attacker')}
        saved={{ kind: 'done', answer: { world, gameId: 'game00000000001' } }}
        onRetry={noop}
        onBack={noop}
        onAgain={noop}
        onReplay={noop}
      />
    </section>
  )
}

function afterwards(result: 'attacker' | 'defender', lives: number) {
  return afterBattle(result, 'FRA', ['NLD', 'BEL'], { lives })
}

/** Your squire made the five: it is named. */
export const WonByYourSquire: Story = {
  name: 'Gewonnen, de schildknaap maakte de vijf',
  render: () => <Result result="attacker" />,
}

/** France's squire made the five: you lose a life, and your squire loses nothing. */
export const LostToTheirSquire: Story = {
  name: 'Verloren, de schildknaap van de ander maakte de vijf',
  render: () => <Result result="defender" lives={2} />,
}
