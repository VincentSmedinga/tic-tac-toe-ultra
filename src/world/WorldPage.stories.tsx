import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ReactNode } from 'react'
import type { Attack } from '../../shared/world-protocol.ts'
import { ASIA } from '../../shared/world/asia.ts'
import { EUROPE } from '../../shared/world/europe.ts'
import { ComputerGame } from '../play/ComputerGame.tsx'
import { getToken, setLastWorld } from '../online/identity.ts'
import { Screen } from '../styleguide/Screen.tsx'
import { Battle, BattleEnd, BattleLapsed } from './Battle.tsx'
import { afterBattle, fakeWorld, sixteenView, viewOf, WORLD_ID, worldWith } from './testApi.ts'
import { loadWorldMap } from './loadMap.ts'
import { WorldEnd } from './WorldEnd.tsx'
import './Battle.css'

/**
 * Playing a world (issue #156): the choice on "Tegen een bot", a battle against a country, what is
 * said after it, and the two ends of a world. Use the toolbar's Thema, Licht of donker and Taal. The
 * map itself is under Wereld.
 */
const meta = {
  title: 'Onderdelen/Wereld spelen',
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

const nearlyAll = EUROPE.map(({ code }) => code).filter((code) => code !== 'MLT')
const nearlyAsia = ASIA.map(({ code }) => code).filter((code) => code !== 'BHR')

/** The part of a game under the board, as a finished battle shows it. */
function Under({ children }: { children: ReactNode }) {
  return <section className="game">{children}</section>
}

/** "Tegen een bot" with Wereld chosen and no world going: your country, the field and your shape. */
export const NewWorld: Story = {
  name: 'Wereld kiezen',
  render: () => <ComputerGame mode="world" world={{ api: fakeWorld().api }} />,
}

/** A world in Asia going: "Je wereld" says its map. */
export const AsiaGoing: Story = {
  name: 'Wereld kiezen, met Je wereld in Azië',
  render: () => {
    setLastWorld(WORLD_ID)
    const fake = fakeWorld({
      world: worldWith(['JPN', 'KOR', 'TWN'], { lives: 2, mapId: 'asia' }),
      token: getToken(),
      mapId: 'asia',
    })
    return <ComputerGame mode="world" world={{ api: fake.api }} />
  },
}

/** The same with a world going: "Je wereld" and "Verder spelen" above the new one. */
export const WorldGoing: Story = {
  name: 'Wereld kiezen, met Je wereld',
  render: () => {
    setLastWorld(WORLD_ID)
    const fake = fakeWorld({
      world: worldWith(['NLD', 'BEL', 'LUX', 'DEU'], { lives: 2 }),
      token: getToken(),
    })
    return <ComputerGame mode="world" world={{ api: fake.api }} />
  },
}

const attack: Attack = {
  id: 'attack000000001',
  country: 'FRA',
  defender: { country: 'FRA', level: 'hard', character: 'wild' },
  shapes: ['cross', 'circle'],
}

/** The game against a country: its title, the bot with its level and character, and your lives. */
export const Fight: Story = {
  name: 'Een aanval',
  render: () => (
    <Battle
      view={viewOf(worldWith(['NLD', 'BEL'], { lives: 2 }))}
      attack={attack}
      token="a-token-for-the-story"
      think={() => new Promise(() => undefined)}
      pause={() => 0}
      onAnswer={() => undefined}
      onBack={() => undefined}
      onAgain={() => undefined}
      onStale={() => undefined}
    />
  ),
}

const noop = () => undefined

function Result({ view }: { view: ReturnType<typeof viewOf> }) {
  return (
    <Under>
      <BattleEnd
        view={view}
        attack={attack}
        saved={{
          kind: 'done',
          answer: { world: view, gameId: 'game00000000001' },
        }}
        onRetry={noop}
        onBack={noop}
        onAgain={noop}
        onReplay={noop}
      />
    </Under>
  )
}

/** Won: the country is yours, how many you have, and which you border now. */
export const Won: Story = {
  name: 'Gewonnen',
  render: () => <Result view={afterBattle('attacker', 'FRA', ['NLD', 'BEL'])} />,
}

/** Lost: a life, never a country. */
export const Lost: Story = {
  name: 'Verloren',
  render: () => <Result view={afterBattle('defender', 'FRA', ['NLD', 'BEL'], { lives: 3 })} />,
}

/** A draw changes nothing: another go at the same country. */
export const Draw: Story = {
  name: 'Gelijkspel',
  render: () => <Result view={afterBattle('draw', 'FRA', ['NLD', 'BEL'])} />,
}

/** The moves are being handed in. */
export const Saving: Story = {
  name: 'Wordt opgeslagen',
  render: () => (
    <Under>
      <BattleEnd
        view={viewOf(worldWith(['NLD']))}
        attack={attack}
        saved={{ kind: 'saving' }}
        onRetry={noop}
        onBack={noop}
        onAgain={noop}
        onReplay={noop}
      />
    </Under>
  ),
}

/** The world dropped the battle while its attacker was away: said at once, with the way back. */
export const Lapsed: Story = {
  name: 'Aanval vervallen',
  render: () => (
    <Under>
      <BattleLapsed view={viewOf(worldWith(['NLD']))} onBack={noop} />
    </Under>
  ),
}

/** The world couldn't be reached: nothing is won or lost yet, and the moves are kept. */
export const SaveFailed: Story = {
  name: 'Opslaan mislukt',
  render: () => (
    <Under>
      <BattleEnd
        view={viewOf(worldWith(['NLD']))}
        attack={attack}
        saved={{ kind: 'failed', error: 'network' }}
        onRetry={noop}
        onBack={noop}
        onAgain={noop}
        onReplay={noop}
      />
    </Under>
  ),
}

/** A battle in a world of sixteen on Eurasia (#281): the title, the bot and your lives, as with one player. */
export const FightOfSixteen: Story = {
  name: 'Een aanval, zestien spelers',
  render: () => (
    <Battle
      view={sixteenView()}
      attack={{
        id: 'attack000000002',
        country: 'POL',
        defender: { country: 'POL', level: 'medium', character: 'balanced' },
        shapes: ['cross', 'circle'],
      }}
      token="a-token-for-the-story"
      think={() => new Promise(() => undefined)}
      pause={() => 0}
      onAnswer={() => undefined}
      onBack={() => undefined}
      onAgain={() => undefined}
      onStale={() => undefined}
    />
  ),
}

/** The end of a world of sixteen (#281): somebody else won, and it says who, among the sixteen. */
export const WorldOverOfSixteen: Story = {
  name: 'Wereld voorbij, zestien spelers',
  render: () => {
    const view = sixteenView()
    const winner = view.players[1]
    return (
      <div className="world-end-page">
        <WorldEnd
          view={{ ...view, winner: winner?.id ?? null, endedAt: view.startedAt + 6 * 86_400_000 }}
          onLook={noop}
          onReplay={noop}
          load={loadWorldMap}
        />
      </div>
    )
  },
}

/** Europe is won: all 47 countries are yours, with a small map in your colour. */
export const WorldWon: Story = {
  name: 'Wereld gewonnen',
  render: () => (
    <div className="world-end-page">
      <WorldEnd
        view={afterBattle('attacker', 'MLT', nearlyAll, { days: 19 })}
        onLook={noop}
        onReplay={noop}
        load={loadWorldMap}
      />
    </div>
  ),
}

/** Asia is won: all 48 countries are yours, with a small map in your colour. */
export const AsiaWon: Story = {
  name: 'Azië gewonnen',
  render: () => (
    <div className="world-end-page">
      <WorldEnd
        view={afterBattle('attacker', 'BHR', nearlyAsia, { days: 23, mapId: 'asia' })}
        onLook={noop}
        onReplay={noop}
        load={loadWorldMap}
      />
    </div>
  ),
}

/** The world is over: the last life went to a country, which takes all yours. */
export const WorldOver: Story = {
  name: 'Wereld voorbij',
  render: () => (
    <div className="world-end-page">
      <WorldEnd
        view={afterBattle('defender', 'FRA', ['NLD', 'BEL', 'DEU'], { lives: 1, days: 6 })}
        onLook={noop}
        onReplay={noop}
      />
    </div>
  ),
}
