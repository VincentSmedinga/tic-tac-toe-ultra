import { readFileSync } from 'node:fs'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Route } from '../online/route.ts'
import { MainNav } from './MainNav.tsx'
import { placeOf } from './place.ts'

const menu = () => within(screen.getByRole('navigation', { name: 'Hoofdmenu' }))

beforeEach(() => {
  window.history.pushState(null, '', '/')
})

describe('MainNav', () => {
  it('is a navigation with the four places, as links', () => {
    render(<MainNav route={{ name: 'start' }} />)
    expect(menu().getByRole('link', { name: 'Start' })).toHaveAttribute('href', '/')
    expect(menu().getByRole('link', { name: 'Spellen' })).toHaveAttribute('href', '/spellen')
    expect(menu().getByRole('link', { name: 'Statistieken' })).toHaveAttribute(
      'href',
      '/statistieken',
    )
    expect(menu().getByRole('link', { name: 'Instellingen' })).toHaveAttribute(
      'href',
      '/instellingen',
    )
  })

  it('marks the place you are in, and only that one', () => {
    const { rerender } = render(<MainNav route={{ name: 'stats' }} />)
    expect(menu().getAllByRole('link', { current: 'page' })).toHaveLength(1)
    expect(menu().getByRole('link', { name: 'Statistieken' })).toHaveAttribute(
      'aria-current',
      'page',
    )

    rerender(<MainNav route={{ name: 'settings' }} />)
    expect(menu().getByRole('link', { name: 'Instellingen' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('takes a game that was played, and its replay, for the games', () => {
    expect(placeOf({ name: 'games' })).toBe('games')
    expect(placeOf({ name: 'game', id: 'abcdefghijklmnop' })).toBe('games')
  })

  it('takes the page about the game for the settings, where it is reached from', () => {
    render(<MainNav route={{ name: 'info' }} />)
    expect(menu().getAllByRole('link', { current: 'page' })).toHaveLength(1)
    expect(menu().getByRole('link', { name: 'Instellingen' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('has no place for a game that is being played', () => {
    const routes: Route[] = [{ name: 'local' }, { name: 'room', code: 'BCDF' }]
    for (const route of routes) expect(placeOf(route)).toBeNull()
    render(<MainNav route={{ name: 'local' }} />)
    expect(menu().queryAllByRole('link', { current: 'page' })).toHaveLength(0)
  })

  it('goes there without loading the page again', async () => {
    render(<MainNav route={{ name: 'start' }} />)
    await userEvent.setup().click(menu().getByRole('link', { name: 'Instellingen' }))
    expect(window.location.pathname).toBe('/instellingen')
  })
})

describe('the CSS of the menu', () => {
  const css = readFileSync('src/layout/MainNav.css', 'utf8')
  const header = readFileSync('src/layout/SiteHeader.css', 'utf8')
  /** The declarations of the first rule that is exactly `.main-nav`. */
  const nav = css.slice(
    css.indexOf('\n.main-nav {'),
    css.indexOf('}', css.indexOf('\n.main-nav {')),
  )

  it('sticks to the bottom of the window, never fixed: it stays part of the page and covers none of its end (issue #132)', () => {
    expect(nav).toMatch(/position: sticky;\s*bottom: 0;/)
    expect(css).not.toMatch(/position:\s*fixed/)
    expect(header).not.toMatch(/position:\s*(fixed|sticky)/)
  })

  it('is there on every screen, a game included: nothing hides it', () => {
    expect(css).not.toMatch(/display:\s*none/)
    expect(css).not.toContain('data-screen')
  })

  it('is as wide as the window, in the page colour, and keeps its tabs clear of the home bar and the corners', () => {
    expect(nav).toContain('background: var(--page)')
    expect(nav).toContain('calc(-1 * max(1rem, env(safe-area-inset-left)))')
    expect(nav).toContain('calc(-1 * max(1rem, env(safe-area-inset-right)))')
    expect(nav).toContain('max(0.25rem, env(safe-area-inset-bottom))')
    expect(nav).toContain('max(0.25rem, env(safe-area-inset-left))')
    // A strip with a top edge, not a floating card.
    expect(css).not.toContain('box-shadow')
  })

  it('stops sticking while the on-screen keyboard is open on a text field', () => {
    expect(css).toMatch(
      /@media \(pointer: coarse\)\s*\{\s*\.app:has\([^{]*:focus\s*\)\s*\.main-nav \{\s*position: relative;/,
    )
  })

  it('is compact in a window less than 30 rem high, with tabs of 44 by 44 px at least', () => {
    expect(css).toMatch(
      /max-height: 29\.99rem\)[^@]*\.main-nav-link \{[^}]*min-width: 2\.75rem;\s*min-height: 2\.75rem;/,
    )
  })
})
