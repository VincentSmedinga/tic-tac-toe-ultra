import type { Meta, StoryObj } from '@storybook/react-vite'
import { useGlobals } from 'storybook/preview-api'
import { Screen } from '../styleguide/Screen.tsx'
import { InfoPage } from './InfoPage.tsx'

const meta = {
  title: 'Onderdelen/Info',
  component: InfoPage,
  parameters: { layout: 'fullscreen' },
  // The page reads the language when it is shown (see .storybook/preview.tsx).
  render: function Render() {
    const [{ language }] = useGlobals()
    return (
      <Screen>
        <InfoPage key={String(language)} />
      </Screen>
    )
  },
} satisfies Meta<typeof InfoPage>

export default meta
type Story = StoryObj<typeof meta>

/** What the game is and how it works, a section per subject, and Over at the end. */
export const Info: Story = {}
