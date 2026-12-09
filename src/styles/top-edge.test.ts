import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import shared from './look-shared.css?raw'

const wallpaper = readFileSync('src/appearance/Wallpaper.css', 'utf8')

/** Every style sheet of the app. */
function styleSheets(dir = 'src'): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return styleSheets(path)
    return entry.name.endsWith('.css') ? [path] : []
  })
}

/** The declarations of the first rule that has exactly this selector. */
function rule(css: string, selector: string) {
  const start = css.indexOf(`\n${selector} {`)
  return start < 0 ? '' : css.slice(start, css.indexOf('}', start))
}

describe('the top and the bottom of the screen on an iPhone (issue #77)', () => {
  it('lies the wallpaper in the page and not in a fixed layer, which iOS gives a bar of its own behind the status bar', () => {
    const rules = `\n${wallpaper}`
    expect(rule(rules, '.wallpaper')).toContain('position: absolute')
    expect(rule(rules, '.wallpaper')).not.toMatch(/position:\s*fixed/)
    expect(rule(shared, 'body')).toContain('position: relative')
  })

  it('has no fixed element of the page left at the top of the screen', () => {
    expect(shared).not.toMatch(/position:\s*fixed/)
  })

  it('fixes or sticks nothing to an edge but the menu at the bottom and the layers of the play mode and the world screen', () => {
    const found = styleSheets().flatMap((path) =>
      [
        ...readFileSync(path, 'utf8')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .matchAll(/position:\s*(fixed|sticky)/g),
      ].map((match) => `${path.replaceAll('\\', '/')}: ${match[1] ?? ''}`),
    )
    expect(found.sort()).toEqual([
      'src/layout/MainNav.css: sticky',
      'src/play/PlayMode.css: fixed',
      'src/world/WorldScreen.css: fixed',
    ])
  })

  it('starts the page under the status bar and a margin, not at the larger of the two', () => {
    expect(rule(shared, '.app')).toContain('padding: calc(1rem + env(safe-area-inset-top))')
  })

  it('leaves no room under the page: the menu runs to the bottom of the device and keeps the home bar clear itself', () => {
    expect(rule(shared, '.app')).not.toContain('safe-area-inset-bottom')
  })
})
