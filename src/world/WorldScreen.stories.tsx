import type { Meta, StoryObj } from '@storybook/react-vite'
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { EUROPE } from '../../shared/world/europe.ts'
import { WorldScreen } from './WorldScreen.tsx'
import { ME, sampleWorld } from './sample.ts'

/**
 * The world screen (issue #155): the map with your countries, the ones you can attack and the
 * bots', a bar, zoom buttons, a card for the chosen country and Lijst, and the same screen for
 * choosing the country you begin in. Europe first, then the stories "Azië" on the map of Asia
 * (issue #180), with its own drawing, zoom and names. Use the toolbar's Thema, Licht of donker and
 * Taal, and the viewport for a phone; the screen is a layer over the whole story, as in the game.
 * The stories that choose a country, zoom or open Lijst press the buttons the way a player does.
 */
const meta = {
  title: 'Onderdelen/Wereld',
  component: WorldScreen,
  parameters: { layout: 'fullscreen' },
  args: { onClose: () => undefined },
} satisfies Meta<typeof WorldScreen>

export default meta
type Story = StoryObj<typeof meta>

/** Presses what `find` gives, the moment it is there (the map comes in a moment after the screen). */
function Pressing({ find, children }: { find: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const press = () => {
      const target = document.querySelector(find)
      if (!target || (target instanceof HTMLButtonElement && target.disabled)) return false
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      return true
    }
    if (press()) return
    const observer = new MutationObserver(() => {
      if (press()) observer.disconnect()
    })
    observer.observe(document.body, { childList: true, subtree: true, attributes: true })
    return () => {
      observer.disconnect()
    }
  }, [find])
  return <div ref={root}>{children}</div>
}

/** Presses the button that `find` gives `times` times, each once the zoom of the one before has ended. */
function PressingTimes({
  find,
  times,
  children,
}: {
  find: string
  times: number
  children: ReactNode
}) {
  useEffect(() => {
    let left = times
    const timer = window.setInterval(() => {
      const target = document.querySelector(find)
      if (!(target instanceof HTMLButtonElement) || target.disabled) return
      // The zoom before has to have ended, or this press stops it halfway.
      if (document.getAnimations().length > 0) return
      target.click()
      left -= 1
      if (left === 0) window.clearInterval(timer)
    }, 300)
    return () => {
      window.clearInterval(timer)
    }
  }, [find, times])
  return <>{children}</>
}

const playing = {
  mode: 'play',
  world: sampleWorld(['BEL']),
  me: ME,
  onAttack: () => undefined,
} as const

/** The start: zoomed in on the Netherlands and Belgium, with what can be attacked striped. */
export const Opening: Story = { args: playing }

/** On a phone: the bar across the top, the buttons down the right, the card across the bottom. */
export const Phone: Story = {
  args: playing,
  globals: { viewport: { value: 'phone', isRotated: false } },
  decorators: [
    (Story) => (
      <Pressing find='path.world-target[data-code="FRA"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** A country you can attack: how it plays, which of yours it borders, and the button. */
export const CanAttack: Story = {
  args: playing,
  decorators: [
    (Story) => (
      <Pressing find='path.world-target[data-code="FRA"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** The card of a country that plays as the Bouwer. */
export const CanAttackBuilder: Story = {
  args: { ...playing, world: sampleWorld([], 0, 'BEL') },
  decorators: [
    (Story) => (
      <Pressing find='path.world-target[data-code="NLD"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** A country you don't border yet: what to conquer first, and no button. */
export const FarAway: Story = {
  args: playing,
  decorators: [
    (Story) => (
      <Pressing find='path.world-land[data-code="POL"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** One of yours. */
export const Yours: Story = {
  args: playing,
  decorators: [
    (Story) => (
      <Pressing find='path.world-land[data-code="NLD"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** Later in a world: five countries won and a life lost. */
export const Further: Story = {
  args: {
    ...playing,
    world: sampleWorld(['BEL', 'LUX', 'FRA', 'CHE', 'ITA'], 1),
  },
}

/** Lijst: what you can attack, easiest first, the key, and what is yours. */
export const List: Story = {
  args: playing,
  decorators: [
    (Story) => (
      <Pressing find=".world-list-button">
        <Story />
      </Pressing>
    ),
  ],
}

/**
 * The same screen where you choose the country you begin in: the colours, the card and Lijst say
 * how hard a start each country is (issue #213), not how strong its bot is. The Netherlands is a
 * medium start, and Sanne has chosen Germany.
 */
export const Choosing: Story = {
  args: {
    mode: 'choose',
    shape: 'cross',
    taken: [{ country: 'DEU', shape: 'circle', name: 'Sanne' }],
    onChoose: () => undefined,
  },
  decorators: [
    (Story) => (
      <Pressing find='path.world-land[data-code="NLD"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/**
 * Sanne has chosen Germany, so nobody may begin in a country that borders it (#258): Belgium is
 * hatched like the land outside the world, and its card says why instead of offering the button.
 */
export const ChoosingNextToAnother: Story = {
  args: {
    mode: 'choose',
    shape: 'cross',
    taken: [{ country: 'DEU', shape: 'circle', name: 'Sanne' }],
    onChoose: () => undefined,
  },
  decorators: [
    (Story) => (
      <Pressing find='path.world-near[data-code="BEL"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** The same in Lijst: the blocked countries say why in their row, and their button can't be used. */
export const ChoosingNextToAnotherList: Story = {
  args: {
    mode: 'choose',
    shape: 'cross',
    taken: [{ country: 'DEU', shape: 'circle', name: 'Sanne' }],
    onChoose: () => undefined,
  },
  decorators: [
    (Story) => (
      <Pressing find=".world-list-button">
        <Story />
      </Pressing>
    ),
  ],
}

/** A hard start on a phone: Estonia, with no neighbour that is easy to beat. */
export const ChoosingPhone: Story = {
  args: {
    mode: 'choose',
    shape: 'cross',
    onChoose: () => undefined,
  },
  globals: { viewport: { value: 'phone', isRotated: false } },
  decorators: [
    (Story) => (
      <Pressing find='path.world-land[data-code="EST"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** Choosing: Lijst with every country by name; the one Sanne took can't be chosen. */
export const ChoosingList: Story = {
  args: {
    mode: 'choose',
    shape: 'cross',
    taken: [{ country: 'DEU', shape: 'circle', name: 'Sanne' }],
    onChoose: () => undefined,
  },
  decorators: [
    (Story) => (
      <Pressing find=".world-list-button">
        <Story />
      </Pressing>
    ),
  ],
}

/** The map is on its way: the bar and the buttons are there. */
export const Loading: Story = {
  args: { ...playing, load: () => new Promise(() => undefined) },
}

/** The map or the world can't load. */
export const Failed: Story = {
  args: {
    ...playing,
    load: () => Promise.reject(new Error('offline')),
    onRetry: () => undefined,
  },
}

/** A world in Asia: you began in Japan and won South Korea and Taiwan (the design's example). */
const inAsia = {
  mode: 'play',
  mapId: 'asia',
  world: sampleWorld(['KOR', 'TWN'], 0, 'JPN', 'asia'),
  me: ME,
  onAttack: () => undefined,
} as const

/** Azië on a phone: "Azië" over "3 van 48 landen", and the Philippines chosen. Try it light and dark. */
export const AsiaPhone: Story = {
  args: inAsia,
  globals: { viewport: { value: 'phone', isRotated: false } },
  decorators: [
    (Story) => (
      <Pressing find='path.world-target[data-code="PHL"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** Azië on a phone, dark, with a country you don't border yet. */
export const AsiaPhoneDark: Story = {
  args: inAsia,
  globals: { viewport: { value: 'phone', isRotated: false }, scheme: 'dark' },
  decorators: [
    (Story) => (
      <Pressing find='path.world-land[data-code="IDN"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** Azië zoomed all the way out on a phone: it fills the width, with sea above and below. */
export const AsiaZoomedOut: Story = {
  args: inAsia,
  globals: { viewport: { value: 'phone', isRotated: false } },
  decorators: [
    (Story) => (
      <PressingTimes find=".world-zoom button:nth-child(2)" times={6}>
        <Story />
      </PressingTimes>
    ),
  ],
}

/** Azië's Lijst: what you can attack, easiest first, and what is yours. */
export const AsiaList: Story = {
  args: inAsia,
  globals: { viewport: { value: 'phone', isRotated: false } },
  decorators: [
    (Story) => (
      <Pressing find=".world-list-button">
        <Story />
      </Pressing>
    ),
  ],
}

/** Choosing in Azië: "Kies je land" over "Azië · 48 landen", with Japan chosen. */
export const AsiaChoosing: Story = {
  args: {
    mode: 'choose',
    mapId: 'asia',
    shape: 'cross',
    onChoose: () => undefined,
  },
  globals: { viewport: { value: 'phone', isRotated: false } },
  decorators: [
    (Story) => (
      <Pressing find='path.world-land[data-code="JPN"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** Choosing in Azië: Mongolia, the card of a country with one neighbour. */
export const AsiaChoosingOneNeighbour: Story = {
  args: {
    mode: 'choose',
    mapId: 'asia',
    shape: 'cross',
    onChoose: () => undefined,
  },
  globals: { viewport: { value: 'phone', isRotated: false } },
  decorators: [
    (Story) => (
      <Pressing find='path.world-land[data-code="MNG"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** Choosing in Azië, Lijst: every country, Singapore, Bahrain and Brunei too. */
export const AsiaChoosingList: Story = {
  args: {
    mode: 'choose',
    mapId: 'asia',
    shape: 'cross',
    onChoose: () => undefined,
  },
  globals: { viewport: { value: 'phone', isRotated: false } },
  decorators: [
    (Story) => (
      <Pressing find=".world-list-button">
        <Story />
      </Pressing>
    ),
  ],
}

/** Azië wide, the whole map next to the bar, the zoom buttons and the card for China. */
export const AsiaWide: Story = {
  args: inAsia,
  decorators: [
    (Story) => (
      <PressingTimes find=".world-zoom button:nth-child(2)" times={6}>
        <Pressing find='path.world-target[data-code="CHN"]'>
          <Story />
        </Pressing>
      </PressingTimes>
    ),
  ],
}

/** A world on Eurasia: you began in Poland and won Germany and Czechia. */
const inEurasia = {
  mode: 'play',
  mapId: 'eurasia',
  world: sampleWorld(['DEU', 'CZE'], 0, 'POL', 'eurasia'),
  me: ME,
  onAttack: () => undefined,
} as const

/** Eurazië on a phone: the wide map is a band across the width, with sea above and below. */
export const EurasiaPhone: Story = {
  args: inEurasia,
  globals: { viewport: { value: 'phone', isRotated: false } },
}

/** Eurazië on a wide screen. */
export const Eurasia: Story = { args: inEurasia }

/** A long name on a phone: "Verenigde Arabische Emiraten" wraps in the card and in its button. */
export const AsiaLongName: Story = {
  args: { ...inAsia, world: sampleWorld([], 0, 'QAT', 'asia') },
  globals: { viewport: { value: 'phone', isRotated: false } },
  decorators: [
    (Story) => (
      <Pressing find='path.world-target[data-code="ARE"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** Europe with every country at one level: the advice then has that level. */
const allAt = (level: 'medium' | 'hard') => EUROPE.map((country) => ({ ...country, level }))

/**
 * The advice (issue #275): Denmark has a dashed gold outline and the pin "Advies" with a flag, and
 * its button for a screen reader ends with "advies". Every striped country stays tappable.
 */
export const AdvicePhone: Story = {
  args: playing,
  globals: { viewport: { value: 'phone', isRotated: false } },
}

/** The card of the advised country: the reason in a gold block under how it plays. */
export const AdviceCard: Story = {
  args: playing,
  globals: { viewport: { value: 'phone', isRotated: false } },
  decorators: [
    (Story) => (
      <Pressing find='path.world-target[data-code="DNK"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** Medium: a draw is likely and a win is possible, said in words. */
export const AdviceMedium: Story = {
  args: { ...playing, map: allAt('medium') },
  globals: { viewport: { value: 'phone', isRotated: false } },
  decorators: [
    (Story) => (
      <Pressing find='path.world-target[aria-label$=", advies"], path.world-target[aria-label$=", advice"], path.world-target[aria-label$=", advys"]'>
        <Story />
      </Pressing>
    ),
  ],
}

/** Every country you can attack is hard: no mark, and one line under the bar. */
export const AdviceNoGoodChoice: Story = {
  args: { ...playing, map: allAt('hard') },
  globals: { viewport: { value: 'phone', isRotated: false } },
}

/** No advice: the connection is lost, so nothing is marked and attacking waits. */
export const AdviceNone: Story = {
  args: { ...playing, lost: true },
  globals: { viewport: { value: 'phone', isRotated: false } },
}

/** Zoomed in on Eurazië, the advised country is off screen: a button on the edge goes to it. */
export const AdviceOffScreen: Story = {
  args: inEurasia,
  globals: { viewport: { value: 'phone', isRotated: false } },
  decorators: [
    (Story) => (
      <PressingTimes find=".world-zoom .world-icon-button" times={3}>
        <Story />
      </PressingTimes>
    ),
  ],
}

/** The same on a wide screen, where the button keeps clear of the bar, the zoom buttons and the card. */
export const AdviceOffScreenWide: Story = {
  args: inEurasia,
  decorators: [
    (Story) => (
      <PressingTimes find=".world-zoom .world-icon-button" times={3}>
        <Story />
      </PressingTimes>
    ),
  ],
}
