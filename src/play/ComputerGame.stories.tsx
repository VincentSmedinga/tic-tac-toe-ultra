import type { Meta, StoryObj } from '@storybook/react-vite'
import { useEffect, useRef } from 'react'
import { CLASSIC_FIELD } from '../../shared/room.ts'
import { Screen } from '../styleguide/Screen.tsx'
import type { BotSeat, BotsChoice } from './bots.ts'
import { ComputerGame } from './ComputerGame.tsx'
import type { Thinker } from './think.ts'
import { thinkOffThread } from './think.ts'

/**
 * Playing against one to four bots (issues #52 and #137): the choices with the list of bots, and
 * the game in the states that only this game has. The stories that open a row or show a game press
 * the buttons the way a player does.
 */
const meta = {
  title: 'Onderdelen/Tegen een bot',
  component: ComputerGame,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <Screen>
        <Story />
      </Screen>
    ),
  ],
} satisfies Meta<typeof ComputerGame>

export default meta
type Story = StoryObj<typeof meta>

/** The start: the classic field and one bot, called "Bot". */
export const Choices: Story = { name: 'De keuzes: één bot' }

const BIGGER = { width: 7, height: 7, winLength: 5 }
const BIG = { width: 15, height: 15, winLength: 5 }

const SEATS: readonly BotSeat[] = [
  { id: 1, shape: 'circle', level: 'hard', character: 'defender' },
  { id: 2, shape: 'heart', level: 'medium', character: 'wild' },
  { id: 3, shape: 'moon', level: 'easy', character: 'balanced' },
  { id: 4, shape: 'square', level: 'hard', character: 'attacker' },
]

function bots(count: number, field: BotsChoice['field']): BotsChoice {
  return { field, starts: 'you', yours: 'cross', bots: SEATS.slice(0, count) }
}

/** Presses the buttons one after the other, each when it is there. */
function Pressing({
  buttons,
  think = thinkOffThread,
  initial,
}: {
  buttons: readonly string[]
  think?: Thinker
  initial?: BotsChoice
}) {
  const wrapper = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let next = 0
    const timer = setInterval(() => {
      const wanted = buttons[next]
      if (wanted === undefined) {
        clearInterval(timer)
        return
      }
      const found = [...(wrapper.current?.querySelectorAll('button') ?? [])].find((button) =>
        (button.getAttribute('aria-label') ?? button.textContent).startsWith(wanted),
      )
      // A cell that can't be played yet is tried again.
      if (!found || found.getAttribute('aria-disabled') === 'true') return
      found.click()
      next++
    }, 50)
    return () => {
      clearInterval(timer)
    }
  }, [buttons])
  return (
    <div ref={wrapper}>
      <ComputerGame think={think} {...(initial ? { initial } : {})} />
    </div>
  )
}

/** Three bots on a bigger field, the second one open with its level, character and shape. */
export const ThreeBots: Story = {
  name: 'Drie bots, één open',
  render: () => <Pressing buttons={['Bot 2 instellen']} initial={bots(3, BIGGER)} />,
}

/** An open bot that plays as the Bouwer: the fifth of the characters. */
export const Builder: Story = {
  name: 'Karakter Bouwer',
  render: () => (
    <Pressing
      buttons={['Bot instellen']}
      initial={{
        ...bots(1, BIGGER),
        bots: [{ id: 1, shape: 'circle', level: 'medium', character: 'builder' }],
      }}
    />
  ),
}

/** Four is the most: "+ Bot erbij" is off and says so. */
export const FourBots: Story = {
  name: 'Vier bots',
  render: () => <Pressing buttons={[]} initial={bots(4, BIG)} />,
}

/** On nine cells a bot has only a level; its character waits for a bigger field. */
export const SmallField: Story = {
  name: 'Op een klein veld',
  render: () => <Pressing buttons={['Bot 1 instellen']} initial={bots(2, CLASSIC_FIELD)} />,
}

/** A smaller field was chosen with four bots: they stay, and Start waits until two go. */
export const FieldLimit: Story = {
  name: 'Meer bots dan het veld neemt',
  render: () => <Pressing buttons={[]} initial={bots(4, CLASSIC_FIELD)} />,
}

const first = ['Start', 'Rij 4, kolom 4']
/** Bot 1 answers at once; Bot 2 never does, so that the screen stays as it is while it thinks. */
const secondThinks: Thinker = (_game, player) =>
  player === 'circle' ? Promise.resolve({ x: 2, y: 2 }) : new Promise(() => undefined)

export const Thinking: Story = {
  name: 'Bot 2 denkt na',
  render: () => <Pressing buttons={first} think={secondThinks} initial={bots(3, BIGGER)} />,
}

/** Their moves are on the board and it is your turn again. */
export const Answered: Story = {
  name: 'Jij bent weer',
  render: () => <Pressing buttons={first} initial={bots(3, BIGGER)} />,
}

const losing = ['Start', 'Rij 2, kolom 1', 'Rij 2, kolom 2']

/** Bot 1 takes the top row, Bot 2 the bottom one, and Bot 1 starts. */
const rows: Thinker = (game, player) => {
  const own = game.moves.filter((move) => move.player === player).length
  return Promise.resolve({ x: own, y: player === 'circle' ? 0 : 2 })
}

export const Lost: Story = {
  name: 'Bot 1 wint',
  render: () => (
    <Pressing
      buttons={losing}
      think={rows}
      initial={{ ...bots(2, CLASSIC_FIELD), starts: 'bots' }}
    />
  ),
}
