import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { houseCodeSchema } from '../../shared/house-protocol.ts'
import { roomCodeSchema } from '../../shared/protocol.ts'
import { worldIdSchema } from '../../shared/world-protocol.ts'
import { pushEntry } from './scroll.ts'

/** Where in the app we are: the start screen, the game on one screen or against bots, a room, a house, played games, the statistics, the settings, or the page that explains the game. */
export type Route =
  | { name: 'start'; notice?: 'bad-code' | 'bad-house-code' }
  | { name: 'local' }
  /** One player against one to four bots, on this screen; `/computer` was its address before. */
  | { name: 'bot' }
  | { name: 'room'; code: string }
  /** A house, where the family meets: see docs/architecture/house.md. */
  | { name: 'house'; code: string }
  | { name: 'games' }
  | { name: 'stats' }
  | { name: 'settings' }
  /** What the game is and how it works: see docs/architecture/app.md. */
  | { name: 'info' }
  /** The replay of one finished game; whether the id is a game is up to the server. */
  | { name: 'game'; id: string }
  /** A world against the countries (docs/architecture/world.md); whether the id is a world is up to the server. */
  | { name: 'world'; id: string }

/** Reads an address of the app; anything it doesn't know is the start screen. */
export function parseRoute(pathname: string): Route {
  const parts = pathname.split('/').filter(Boolean)
  if (parts.length === 1 && parts[0] === 'samen') return { name: 'local' }
  if (parts.length === 1 && (parts[0] === 'bot' || parts[0] === 'computer')) return { name: 'bot' }
  if (parts.length === 1 && parts[0] === 'spellen') return { name: 'games' }
  if (parts.length === 1 && parts[0] === 'statistieken') return { name: 'stats' }
  if (parts.length === 1 && parts[0] === 'instellingen') return { name: 'settings' }
  if (parts.length === 1 && parts[0] === 'info') return { name: 'info' }
  if (parts.length === 2 && parts[0] === 'spel') return { name: 'game', id: parts[1] ?? '' }
  if (parts.length === 2 && parts[0] === 'wereld') {
    // An address that is no world's id can't be one, so it is the start screen like any unknown one.
    const id = parts[1] ?? ''
    return worldIdSchema.safeParse(id).success ? { name: 'world', id } : { name: 'start' }
  }
  if (parts.length === 2 && parts[0] === 'kamer') {
    const code = (parts[1] ?? '').toUpperCase()
    return roomCodeSchema.safeParse(code).success
      ? { name: 'room', code }
      : { name: 'start', notice: 'bad-code' }
  }
  if (parts.length === 2 && parts[0] === 'huis') {
    const code = parts[1] ?? ''
    return houseCodeSchema.safeParse(code).success
      ? { name: 'house', code }
      : { name: 'start', notice: 'bad-house-code' }
  }
  return { name: 'start' }
}

export function roomPath(code: string): string {
  return `/kamer/${code}`
}

export function housePath(code: string): string {
  return `/huis/${code}`
}

export function gamePath(id: string): string {
  return `/spel/${encodeURIComponent(id)}`
}

export function worldPath(id: string): string {
  return `/wereld/${encodeURIComponent(id)}`
}

/** The address the page had before, for a link or an installed shortcut that still has it. */
const OLD_PATHS: Readonly<Record<string, string>> = { '/computer': '/bot', '/computer/': '/bot' }

/** Puts the address of today in the browser for an old one, without a new history entry. */
export function replaceOldPath(): void {
  const path = OLD_PATHS[window.location.pathname]
  if (path === undefined) return
  const { search, hash } = window.location
  window.history.replaceState(window.history.state, '', `${path}${search}${hash}`)
}

const listeners = new Set<() => void>()

/** Whether this page was moved around in with `navigate`, so that back leads to a screen of the app. */
let navigated = false

/** Whether back leads somewhere in the app: not when the page was opened at this address. */
export function canGoBack(): boolean {
  return navigated
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener('popstate', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('popstate', listener)
  }
}

/**
 * Goes to another address of the app without loading the page again. Where the browser can, the
 * old screen slides away and the new one comes in (a view transition, which the style decides
 * the look of, or switches off); everywhere else the new screen is simply there. The new screen
 * starts at the top, and the place on the old one is kept for when back comes to it (`scroll.ts`).
 */
export function navigate(path: string): void {
  navigated = true
  const go = () => {
    pushEntry(path)
    for (const listener of listeners) listener()
    window.scrollTo(0, 0)
  }
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!calm && typeof document.startViewTransition === 'function') {
    document.startViewTransition(() => {
      flushSync(go)
    })
  } else {
    go()
  }
}

/**
 * Puts another address of the app in the place of this one, without a new entry in the history:
 * for a screen that has done its job, such as the room of a world that has started, which back
 * should not come to again.
 */
export function replaceWith(path: string): void {
  window.history.replaceState(window.history.state, '', path)
  for (const listener of listeners) listener()
  window.scrollTo(0, 0)
}

function pathname(): string {
  return window.location.pathname
}

/** The route of the address in the browser, and it changes with the address. */
export function useRoute(): Route {
  const path = useSyncExternalStore(subscribe, pathname)
  return parseRoute(path)
}
