import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ReactNode } from 'react'
import { useGlobals } from 'storybook/preview-api'
import type { StateMessage } from '../../shared/protocol.ts'
import { roomConfig } from '../../shared/room.ts'
import { OnlineGame } from '../online/OnlineGame.tsx'
import type { Route } from '../online/route.ts'
import type { StartedState } from '../online/started.ts'
import { SettingsPage } from '../settings/SettingsPage.tsx'
import { Screen } from '../styleguide/Screen.tsx'
import { MainNav } from './MainNav.tsx'
import { SiteHeader } from './SiteHeader.tsx'

/**
 * The menu at the bottom of the window (issue #132): a strip as wide as the window with the top edge
 * of the look, on every screen and at every width. Use the toolbar's Thema and Licht of donker for
 * the three looks, light and dark, and the viewport for a phone, a tablet and a phone that is turned.
 */
const meta = {
  title: 'Onderdelen/Hoofdmenu',
  component: MainNav,
  parameters: { layout: 'fullscreen' },
  // The menu reads the language when it is shown, so it starts afresh when the toolbar changes it.
  render: function Render(args) {
    const [{ language }] = useGlobals()
    return (
      <Screen>
        <MainNav key={String(language)} {...args} />
      </Screen>
    )
  },
} satisfies Meta<typeof MainNav>

export default meta
type Story = StoryObj<typeof meta>

/** A whole screen as the game shows it: the header, the menu and the screen in `main`. */
function Page({ route, children }: { route: Route; children: ReactNode }) {
  const [{ language }] = useGlobals()
  const inGame = route.name === 'local' || route.name === 'computer' || route.name === 'room'
  return (
    <div key={String(language)} className="app" data-screen={inGame ? 'game' : 'page'}>
      <SiteHeader />
      <MainNav route={route} />
      <main>{children}</main>
    </div>
  )
}

/** A room of two on 3 × 3, a few moves in. */
function game(): StartedState {
  const config = roomConfig(0, ['cross', 'circle'], { width: 3, height: 3, winLength: 3 })
  const players: StateMessage['players'] = [
    { id: 'X', shape: 'cross', name: 'Anna', connected: true },
    { id: 'O', shape: 'circle', connected: true },
  ]
  return {
    type: 'state',
    code: 'BCDF',
    you: 'O',
    field: { width: 3, height: 3, winLength: 3 },
    seats: 2,
    round: 0,
    players,
    config: { ...config, players: [...config.players] },
    moves: [
      { player: 'cross', x: 1, y: 1 },
      { player: 'circle', x: 0, y: 0 },
      { player: 'cross', x: 2, y: 1 },
    ],
  }
}

/** The place you are in is marked: here the start. */
export const OnTheStartScreen: Story = {
  name: 'Op het beginscherm',
  args: { route: { name: 'start' } },
}

export const OnTheSettings: Story = {
  name: 'Op de instellingen',
  args: { route: { name: 'settings' } },
}

/** A game that is being played has no place of its own: no tab is marked. */
export const WhilePlaying: Story = {
  name: 'Tijdens het spel',
  args: { route: { name: 'local' } },
}

/** A long page: the bar stays at the bottom of the window, and at the end it sits after the page. */
export const OnALongPage: Story = {
  name: 'Op een lange pagina',
  args: { route: { name: 'settings' } },
  globals: { viewport: { value: 'phone', isRotated: false } },
  render: (args) => (
    <Page route={args.route}>
      <SettingsPage />
    </Page>
  ),
}

/** A game on a phone: the header shows nothing, and the Start tab is the way back. */
export const InAGameOnAPhone: Story = {
  name: 'In een spel op een telefoon',
  args: { route: { name: 'room', code: 'BCDF' } },
  globals: { viewport: { value: 'phone', isRotated: false } },
  render: (args) => (
    <Page route={args.route}>
      <OnlineGame state={game()} send={() => undefined} />
    </Page>
  ),
}

/** A phone that is turned (less than 30 rem high): the bar is compact, the icon beside the name. */
export const Compact: Story = {
  name: 'Compact, een telefoon die gedraaid is',
  args: { route: { name: 'room', code: 'BCDF' } },
  globals: { viewport: { value: 'phone', isRotated: true } },
  render: (args) => (
    <Page route={args.route}>
      <OnlineGame state={game()} send={() => undefined} />
    </Page>
  ),
}
