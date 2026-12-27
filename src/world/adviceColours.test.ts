import { describe, expect, it } from 'vitest'
import { contrast } from '../styles/color.ts'
import { themes } from '../styles/tokens.ts'
import advice from './Advice.css?raw'
import drawn from '../styles/look-drawn.css?raw'
import playful from '../styles/look-playful.css?raw'
import calm from '../styles/look-calm.css?raw'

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

const [goldLight, goldDark] = tokens(advice)

/**
 * The gold of the advice is one set per scheme, in all three looks: Getekend, Speels and Rustig
 * differ in shape and type but take their colours from the same scheme tokens, so the page colour
 * of a scheme is the page of every look.
 */
describe.each([
  ['light', goldLight, themes.light],
  ['dark', goldDark, themes.dark],
])('the gold of the advice in the %s scheme', (_, gold, theme) => {
  const get = (tokens: Record<string, string>, name: string) => {
    const value = tokens[name]
    expect(value, name).toBeDefined()
    return value ?? ''
  }

  it('has text on the label and the card block that reads at 4.5:1', () => {
    expect(
      contrast(get(gold, '--world-advice-ink'), get(gold, '--world-advice-fill')),
    ).toBeGreaterThanOrEqual(4.5)
  })

  it('has a line and a flag that show against the label, and its border against the page', () => {
    const line = get(gold, '--world-advice-line')
    expect(contrast(line, get(gold, '--world-advice-fill'))).toBeGreaterThanOrEqual(3)
    expect(contrast(line, get(theme, '--page'))).toBeGreaterThanOrEqual(3)
  })

  it('has a dashed outline that shows against its halo, which it sits on over any land', () => {
    // The gold alone would not show on the darkest land, so the halo, the page's own colour, is
    // under it: the outline is read against the halo and not against the colour of the land.
    expect(
      contrast(get(gold, '--world-advice-line'), get(gold, '--world-advice-halo')),
    ).toBeGreaterThanOrEqual(3)
  })
})

/**
 * The three looks (Getekend, Speels, Rustig) take their colours from the scheme's tokens: none of
 * them sets the page colour or the gold, so the tests above hold in each of them.
 */
describe('the three looks', () => {
  it.each([
    ['Getekend', drawn],
    ['Speels', playful],
    ['Rustig', calm],
  ])('leave the page colour and the gold of the advice to the scheme in %s', (_, css) => {
    expect(css).not.toMatch(/--page\s*:/)
    expect(css).not.toMatch(/--world-advice/)
  })
})
