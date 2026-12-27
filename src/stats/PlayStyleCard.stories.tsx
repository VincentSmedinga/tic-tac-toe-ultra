import type { Meta, StoryObj } from '@storybook/react-vite'
import { useEffect } from 'react'
import { Screen } from '../styleguide/Screen.tsx'
import { exampleGames } from './exampleGames.ts'
import { PlayStyleCard } from './PlayStyleCard.tsx'
import { clearRecordedGames, recordGame } from './playStyleRecord.ts'
import type { Bot } from '../../shared/game/index.ts'

/**
 * "Zo speel jij", the first card of Statistieken: a guess at the character and level the last
 * games of this device look most like. Below eight games it is marked "voorlopig"; where the level
 * is Makkelijk or Moeilijk it adds that the character is not certain yet.
 */
function Kept({ bot, games }: { bot: Bot; games: number }) {
  // The device's record is what the card reads, so a story keeps these games for as long as it shows.
  clearRecordedGames()
  for (const game of exampleGames(bot, games).reverse()) recordGame(game)
  useEffect(() => clearRecordedGames, [])
  return <PlayStyleCard />
}

const meta = {
  title: 'Onderdelen/Zo speel jij',
  component: PlayStyleCard,
  decorators: [
    (Story) => (
      <Screen>
        <Story />
      </Screen>
    ),
  ],
} satisfies Meta<typeof PlayStyleCard>

export default meta
type Story = StoryObj<typeof meta>

/** Nothing kept yet, or one or two games: how many are still needed and which games count. */
export const NoneKept: Story = {
  name: 'Nog geen spellen',
  render: () => <Kept bot={{ level: 'medium', character: 'builder' }} games={0} />,
}

export const OneKept: Story = {
  name: 'Eén spel bewaard',
  render: () => <Kept bot={{ level: 'medium', character: 'builder' }} games={1} />,
}

export const TwoKept: Story = {
  name: 'Twee spellen bewaard',
  render: () => <Kept bot={{ level: 'medium', character: 'builder' }} games={2} />,
}

/** Eight games: no "voorlopig". */
export const Eight: Story = {
  name: 'Acht spellen',
  render: () => <Kept bot={{ level: 'medium', character: 'builder' }} games={8} />,
}

/** Three to seven games: "voorlopig". */
export const Preliminary: Story = {
  name: 'Voorlopig: vijf spellen',
  render: () => <Kept bot={{ level: 'medium', character: 'attacker' }} games={5} />,
}

/** The level read is Makkelijk: "nog niet zeker" about the character. */
export const Unsure: Story = {
  name: 'Makkelijk: karakter nog niet zeker',
  render: () => <Kept bot={{ level: 'easy', character: 'defender' }} games={8} />,
}
