import { describe, expect, it } from 'vitest'
import { contrast } from '../styles/color.ts'
import squires from './Squires.css?raw'
import screen from './WorldScreen.css?raw'

/** The `--name: #hex` tokens of the light and the dark scheme of a stylesheet. */
function tokens(css: string): readonly [Record<string, string>, Record<string, string>] {
  const read = (part: string) =>
    Object.fromEntries(
      [...part.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})/gi)].map(
        ([, name = '', hex = '']): [string, string] => [name, hex],
      ),
    )
  const [light = '', dark = ''] = css.split(":root[data-scheme='dark']")
  return [read(light), read(dark)]
}

const [dotsLight, dotsDark] = tokens(squires)
const [fillsLight, fillsDark] = tokens(screen)

// On a player's colour the dots are the page's colour, which `palette.test.ts` tests shapes against.
describe.each([
  ['light', dotsLight, fillsLight],
  ['dark', dotsDark, fillsDark],
])('the dots of a squire in the %s scheme', (_, dots, fills) => {
  it.each(['easy', 'medium', 'hard'])('show on a country that is %s', (level) => {
    const dot = dots[`--world-dot-${level}`]
    const fill = fills[`--world-${level}`]
    expect(dot).toBeDefined()
    expect(fill).toBeDefined()
    expect(contrast(dot ?? '', fill ?? '')).toBeGreaterThanOrEqual(3)
  })
})
