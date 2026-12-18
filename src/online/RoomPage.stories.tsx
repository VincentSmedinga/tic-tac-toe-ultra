import type { Meta, StoryObj } from '@storybook/react-vite'
import { Screen } from '../styleguide/Screen.tsx'
import { RoomPage } from './RoomPage.tsx'
import type { RoomDeps } from './useRoom.ts'

/** What a room shows instead of a game when it won't have this player. */
const meta = {
  title: 'Onderdelen/Kamer geweigerd',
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

/** A room with bom en gum turns away an app that can't play with them: only a refresh helps. */
const tooOld: RoomDeps = {
  api: {
    createRoom: () => Promise.resolve('BCDF'),
    roomExists: () => Promise.resolve(true),
  },
  createSocket: () => {
    const socket: Partial<WebSocket> = { send: () => undefined, close: () => undefined }
    window.setTimeout(() => {
      const data = JSON.stringify({ type: 'error', error: 'app-too-old' })
      socket.onmessage?.call(socket as WebSocket, new MessageEvent('message', { data }))
    })
    return socket as WebSocket
  },
}

export const AppTooOld: Story = {
  render: () => <RoomPage code="BCDF" deps={tooOld} />,
}
