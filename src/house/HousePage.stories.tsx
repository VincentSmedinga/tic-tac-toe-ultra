import type { Meta, StoryObj } from '@storybook/react-vite'
import type { HouseState } from '../../shared/house-protocol.ts'
import type { WorldView } from '../../shared/world-protocol.ts'
import type { GameSummary } from '../../shared/protocol.ts'
import { Lost } from '../online/RoomPage.tsx'
import { Screen } from '../styleguide/Screen.tsx'
import { HouseEnter, HouseStopped, HouseView } from './HousePage.tsx'

/**
 * A house (issues #95, #96, #97 and #104): who you are before you come in, and the house from the
 * inside, with who is there, the numbers after names that people share, what you can do with
 * somebody who is free, the shapes the others have, starting a game, an invitation and how the
 * others invited with you answered, the games of the house with "Kijk mee" and its worlds, and what somebody sees
 * who was taken out. Use the toolbar's
 * Thema, Licht of donker and Taal, and a phone's viewport, to see it in every look and language.
 */
const meta = {
  title: 'Onderdelen/Huis',
  parameters: { layout: 'padded' },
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

const nothing = () => undefined

const family: HouseState = {
  type: 'state',
  code: '482915',
  you: 'a',
  members: [
    { id: 'a', name: 'Anna', shape: 'heart', status: 'free' },
    { id: 'b', name: 'Opa', shape: 'fort', status: 'free' },
    { id: 'c', name: 'Anna', number: 2, shape: 'star', status: 'playing' },
    { id: 'd', name: 'Bas', status: 'watching' },
  ],
}

/** Opa invites Anna, Oma and Bas; Oma has said yes and Bas no. */
const invitation: NonNullable<HouseState['invitation']> = {
  from: 'b',
  field: { width: 7, height: 7, winLength: 5 },
  people: [
    { id: 'a', answer: 'open' },
    { id: 'e', answer: 'yes' },
    { id: 'd', answer: 'no' },
  ],
}

const invited: HouseState = {
  type: 'state',
  code: '482915',
  you: 'a',
  members: [
    { id: 'a', name: 'Anna', shape: 'heart', status: 'invited' },
    { id: 'b', name: 'Opa', shape: 'fort', status: 'inviting' },
    { id: 'e', name: 'Oma', shape: 'moon', status: 'invited' },
    { id: 'd', name: 'Bas', shape: 'bolt', status: 'free' },
    { id: 'c', name: 'Anna', number: 2, shape: 'star', status: 'playing' },
  ],
  invitation,
}

/** Before coming in: the name of last time is filled in. */
export const WhoAreYou: Story = {
  name: 'Wie ben je?',
  render: () => <HouseEnter code="482915" onEnter={nothing} />,
}

/** The first one in the house, waiting for the others. */
export const Alone: Story = {
  name: 'Alleen in het huis',
  render: () => (
    <HouseView
      state={{ ...family, members: [{ id: 'a', name: 'Anna', status: 'free' }] }}
      send={nothing}
    />
  ),
}

/** Somebody else has invited you: "Speel mee" or "Nee, dank je", and how the others answered. */
export const Invited: Story = {
  name: 'Uitgenodigd',
  render: () => <HouseView state={invited} send={nothing} />,
}

/** You said yes: waiting for the others, or for the minute to be over. */
export const Waiting: Story = {
  name: 'Wachten op de anderen',
  render: () => (
    <HouseView
      state={{
        ...invited,
        invitation: {
          ...invitation,
          people: invitation.people.map((person) =>
            person.id === 'a' ? { ...person, answer: 'yes' } : person,
          ),
        },
      }}
      send={nothing}
    />
  ),
}

export const WaitingWithTools: Story = {
  name: 'Wachten, met bom en gum',
  render: () => (
    <HouseView
      state={{
        ...invited,
        invitation: {
          ...invitation,
          tools: true,
          people: invitation.people.map((person) => ({ ...person, answer: 'yes' as const })),
        },
      }}
      send={nothing}
    />
  ),
}

/** You invited the others: those who haven't answered are "uitgenodigd". */
export const Inviting: Story = {
  name: 'Je nodigt uit',
  render: () => (
    <HouseView
      state={{
        ...invited,
        you: 'b',
      }}
      send={nothing}
    />
  ),
}

/** Back in the house during a game: the way back to it. */
export const Playing: Story = {
  name: 'Je speelt',
  render: () => (
    <HouseView
      state={{
        ...family,
        members: family.members.map((member) =>
          member.id === 'a' ? { ...member, status: 'playing' } : member,
        ),
        room: 'BCDF',
      }}
      send={nothing}
    />
  ),
}

/** Nobody said yes in time. */
export const InvitationOff: Story = {
  name: 'Uitnodiging vervallen',
  render: () => <HouseView state={family} send={nothing} problem="invitation-off" />,
}

/** Four people, two of them called Anna, one still choosing a shape; Anna can invite Opa. */
export const Family: Story = {
  name: 'De familie is er',
  render: () => <HouseView state={family} send={nothing} />,
}

/** A tap on somebody who is free unfolds their row: "Uitnodigen" and "Uit het huis halen". */
export const OpenRow: Story = {
  name: 'Een rij open',
  render: () => <HouseView state={family} send={nothing} />,
  play: ({ canvasElement }) => {
    canvasElement.querySelector<HTMLButtonElement>('.house-person-row')?.click()
  },
}

/** Opa, Oma, Bas and Cor are free, and Anna can invite them. */
const many: HouseState = {
  ...family,
  members: [
    { id: 'a', name: 'Anna', shape: 'heart', status: 'free' },
    { id: 'b', name: 'Opa', shape: 'fort', status: 'free' },
    { id: 'e', name: 'Oma', shape: 'moon', status: 'free' },
    { id: 'd', name: 'Bas', shape: 'bolt', status: 'free' },
    { id: 'f', name: 'Cor', shape: 'star', status: 'free' },
  ],
}

/** Clicks the buttons of the form one after the other, the page drawn again after each. */
async function clickAll(canvas: HTMLElement, ...selectors: string[]): Promise<void> {
  for (const selector of selectors) {
    canvas.querySelector<HTMLElement>(selector)?.click()
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

// The fields are in the last fieldset of the form.
const presets = '.house-invite > .field-picker:last-of-type .field-presets button'
// Who plays, the bots, then the choice: the bots are hidden once Wereld is chosen.
const worldMode = '.house-invite > fieldset:nth-of-type(3) .field-presets button:nth-child(2)'
const box = (n: number) => `.house-invite-person:nth-of-type(${n.toString()}) input`
const addBot = '.house-invite .bot-add-button'
const submit = '.house-invite button[type="submit"]'

/** Classic 3 × 3 takes three players: with two ticked, the others can't be ticked. */
export const InviteFull: Story = {
  name: 'Uitnodigen: het veld is vol',
  render: () => <HouseView state={many} send={nothing} />,
  play: async ({ canvasElement }) => {
    await clickAll(canvasElement, `${presets}:nth-child(1)`, box(1), box(2))
  },
}

/** Three ticked on a bigger field, then classic chosen: they stay ticked, and "Nodig uit" says why not. */
export const InviteTooMany: Story = {
  name: 'Uitnodigen: te veel voor het veld',
  render: () => <HouseView state={many} send={nothing} />,
  play: async ({ canvasElement }) => {
    await clickAll(
      canvasElement,
      `${presets}:nth-child(2)`,
      box(1),
      box(2),
      box(3),
      `${presets}:nth-child(1)`,
      submit,
    )
  },
}

/** "Wereld" chosen: only fields of more than 36 cells, 7 × 7 first, and at most eight people. */
export const InviteWorld: Story = {
  name: 'Uitnodigen: een wereld',
  render: () => <HouseView state={many} send={nothing} />,
  play: async ({ canvasElement }) => {
    await clickAll(canvasElement, worldMode, box(1), box(2))
  },
}

/** "Wereld" with Azië chosen in the tiles "Kaart" (#182): the invitation is for a world in Asia. */
export const InviteWorldInAsia: Story = {
  name: 'Uitnodigen: een wereld in Azië',
  render: () => <HouseView state={many} send={nothing} />,
  play: async ({ canvasElement }) => {
    await clickAll(canvasElement, worldMode, '.house-invite .map-tile:nth-child(2)', box(1), box(2))
  },
}

export const InvitedWithTools: Story = {
  name: 'Uitgenodigd met bom en gum',
  render: () => (
    <HouseView state={{ ...invited, invitation: { ...invitation, tools: true } }} send={nothing} />
  ),
}

/** Opa invites to a world in Europe: "nodigt je uit voor een wereld in Europa". */
export const InvitedToWorld: Story = {
  name: 'Uitgenodigd voor een wereld',
  render: () => (
    <HouseView
      state={{ ...invited, invitation: { ...invitation, world: true, map: 'europe' } }}
      send={nothing}
    />
  ),
}

/** Opa invites to a world in Asia (#182): the title and the line say the map. */
export const InvitedToWorldInAsia: Story = {
  name: 'Uitgenodigd voor een wereld in Azië',
  render: () => (
    <HouseView
      state={{ ...invited, invitation: { ...invitation, world: true, map: 'asia' } }}
      send={nothing}
    />
  ),
}

/** You said yes to a world: waiting for the others, or for the minute to be over. */
export const WaitingForWorld: Story = {
  name: 'Wachten op de anderen (wereld)',
  render: () => (
    <HouseView
      state={{
        ...invited,
        invitation: {
          ...invitation,
          world: true,
          people: invitation.people.map((person) =>
            person.id === 'a' ? { ...person, answer: 'yes' } : person,
          ),
        },
      }}
      send={nothing}
    />
  ),
}

/** Bas is ticked and two bots play along on 15 × 15; the first bot's row is open (#139). */
export const InviteBots: Story = {
  name: 'Uitnodigen: met bots',
  render: () => <HouseView state={many} send={nothing} />,
  play: async ({ canvasElement }) => {
    await clickAll(
      canvasElement,
      `${presets}:nth-child(3)`,
      box(3),
      addBot,
      addBot,
      '.house-invite .bot-row-button',
    )
  },
}

/** Four bots: "+ Bot erbij" is off, and says that four is the most. */
export const InviteFourBots: Story = {
  name: 'Uitnodigen: vier bots',
  render: () => <HouseView state={many} send={nothing} />,
  play: async ({ canvasElement }) => {
    await clickAll(canvasElement, `${presets}:nth-child(3)`, box(1), addBot, addBot, addBot, addBot)
  },
}

/** Ten people are free besides Anna. */
const crowd: HouseState = {
  ...family,
  members: [
    { id: 'a', name: 'Anna', shape: 'heart', status: 'free' },
    ...(['fort', 'moon', 'bolt', 'star', 'waves', 'anchor', 'omega', 'psi', 'sigma'] as const).map(
      (shape, index) => ({
        id: `p${index.toString()}`,
        name: ['Opa', 'Oma', 'Bas', 'Cor', 'Daan', 'Eva', 'Fenna', 'Gert', 'Hanna'][index] ?? '',
        shape,
        status: 'free' as const,
      }),
    ),
  ],
}

/** Nine people and two bots: with Anna that makes twelve, so nobody and no bot more can come. */
export const InviteTwelve: Story = {
  name: 'Uitnodigen: twaalf spelers',
  render: () => <HouseView state={crowd} send={nothing} />,
  play: async ({ canvasElement }) => {
    await clickAll(
      canvasElement,
      `${presets}:nth-child(3)`,
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(box),
      addBot,
      addBot,
    )
  },
}

/** A bot and nobody ticked: "Nodig uit" sends nothing and says to invite somebody too. */
export const InviteBotsAlone: Story = {
  name: 'Uitnodigen: alleen bots',
  render: () => <HouseView state={many} send={nothing} />,
  play: async ({ canvasElement }) => {
    await clickAll(canvasElement, addBot, submit)
  },
}

/** Opa invites Anna to a game with two bots: the invitation says so. */
export const InvitedWithBots: Story = {
  name: 'Uitgenodigd met bots',
  render: () => (
    <HouseView state={{ ...invited, invitation: { ...invitation, bots: 2 } }} send={nothing} />
  ),
}

/** Somebody took you out of the house: only the way back to the start. */
export const Removed: Story = {
  name: 'Uit het huis gehaald',
  render: () => <HouseStopped problem="removed" onRetry={nothing} />,
}

/** The shape somebody tried was taken by somebody else just before. */
export const ShapeTaken: Story = {
  name: 'Vorm al bezet',
  render: () => <HouseView state={family} send={nothing} problem="shape-taken" />,
}

/** The bots of a game between two rounds keep their shapes: the picker shows them as taken. */
export const BotsBetweenRounds: Story = {
  name: 'Vormen van bots tussen twee rondes',
  render: () => <HouseView state={{ ...family, between: [['cross', 'circle']] }} send={nothing} />,
}

/** The connection is gone for a moment: the house stays, with the banner above it. */
export const ConnectionLost: Story = {
  name: 'Verbinding weg',
  render: () => (
    <HouseView state={family} send={nothing} banner={<Lost onRetry={nothing} connecting />} />
  ),
}

/** Opa, Anna (2) and a bot play on 7 × 7 and Bas watches; below, the games played in the house. */
const withGames: HouseState = {
  ...family,
  members: [
    { id: 'a', name: 'Anna', shape: 'heart', status: 'free' },
    { id: 'b', name: 'Opa', shape: 'fort', status: 'playing' },
    { id: 'c', name: 'Anna', number: 2, shape: 'star', status: 'playing' },
    { id: 'd', name: 'Bas', shape: 'moon', status: 'watching' },
  ],
  games: [
    {
      room: 'BCDF',
      field: { width: 7, height: 7, winLength: 5 },
      players: ['b', 'c'],
      guests: ['d'],
      // A bot plays along (#139).
      bots: ['square'],
    },
  ],
  played: 2,
}

const PLAYED: GameSummary[] = [
  {
    id: 'playedplayedpla1',
    finishedAt: Date.UTC(2026, 11, 9, 19, 42),
    players: [
      { id: 'fort', name: 'Opa' },
      { id: 'heart', name: 'Anna' },
    ],
    result: { kind: 'won', winner: 'heart' },
    width: 3,
    height: 3,
    moves: 7,
  },
  {
    id: 'playedplayedpla2',
    finishedAt: Date.UTC(2026, 11, 9, 19, 31),
    players: [
      { id: 'fort', name: 'Opa' },
      { id: 'star', name: 'Anna' },
      { id: 'moon', name: 'Bas' },
    ],
    result: { kind: 'draw' },
    width: 5,
    height: 5,
    moves: 25,
  },
]

/** The games of the house: one being played, with "Kijk mee", and the ones played before. */
export const Games: Story = {
  name: 'Spellen in het huis',
  render: () => <HouseView state={withGames} send={nothing} played={PLAYED} />,
}

/** The played games could not be fetched: the game being played is still there. */
export const GamesFailed: Story = {
  name: 'Spellen in het huis: niet op te halen',
  render: () => <HouseView state={withGames} send={nothing} played={null} playedFailed />,
}

const WORLD_FIELD = { width: 7, height: 7, winLength: 5 }

/** How a world goes, as the world answers: going, or ended with a winner (a player id) or none. */
function worldView(id: string, winner: string | null, ended: boolean): WorldView {
  return {
    id,
    map: 'europe',
    squires: [],
    field: WORLD_FIELD,
    players: [
      { id: '1', name: 'Opa', shape: 'fort', country: 'NLD', lives: 3 },
      { id: '2', name: 'Anna', shape: 'heart', country: 'BEL', lives: ended ? 0 : 2 },
    ],
    owners: {},
    battles: [],
    fights: [],
    startedAt: Date.UTC(2026, 11, 8),
    endedAt: ended ? Date.UTC(2026, 11, 9) : null,
    winner,
  }
}

/** Opa and Anna play a world, won one before, and a third one ended without a winner. */
const withWorlds: HouseState = {
  ...withGames,
  worlds: [
    {
      id: 'worldgoingworld1',
      map: 'asia',
      field: WORLD_FIELD,
      players: [
        { name: 'Opa', shape: 'fort' },
        { name: 'Anna', shape: 'heart' },
      ],
    },
    {
      id: 'worldwonworldwo1',
      map: 'europe',
      field: WORLD_FIELD,
      players: [
        { name: 'Opa', shape: 'fort' },
        { name: 'Anna', shape: 'heart' },
      ],
    },
    {
      id: 'worldoverworldo1',
      map: 'europe',
      field: { width: 9, height: 9, winLength: 5 },
      players: [
        { name: 'Opa', shape: 'fort' },
        { name: 'Bas', shape: 'moon' },
      ],
    },
  ],
}

/** The worlds of the house under "Werelden": going, won by Opa, and over; each with "Bekijk". */
export const Worlds: Story = {
  name: 'Spellen in het huis: werelden',
  render: () => (
    <HouseView
      state={withWorlds}
      send={nothing}
      played={PLAYED}
      worlds={{
        worldgoingworld1: worldView('worldgoingworld1', null, false),
        worldwonworldwo1: worldView('worldwonworldwo1', '1', true),
        worldoverworldo1: worldView('worldoverworldo1', null, true),
      }}
    />
  ),
}
