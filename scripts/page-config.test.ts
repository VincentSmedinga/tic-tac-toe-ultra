import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import config from '../cloudflare.config.ts'
import { PAGE_PATHS, SHARE_IMAGE, isPage, withAbsoluteImage } from '../server/page.ts'

const root = new URL('../', import.meta.url)
const page = readFileSync(new URL('index.html', root), 'utf8')

const { worker } = config

// A class that is missing from `exports`, or has other storage, stops the deploy.
describe('the Durable Objects', () => {
  it('are each declared in exports with SQLite storage, and bound to this Worker', () => {
    const bound = Object.values(worker.env).filter((b) => b.type === 'durable-object')
    expect(bound.map((b) => [b.exportName, b.worker])).toEqual(
      Object.keys(worker.exports).map((name) => [name, worker.name]),
    )
    for (const entry of Object.values(worker.exports)) {
      expect(entry).toEqual({ type: 'durable-object', storage: 'sqlite' })
    }
  })
})

describe('the pages of the app', () => {
  it('are the addresses of the router (src/online/route.ts), and nothing else', () => {
    for (const path of [
      '/',
      '/samen',
      '/bot',
      '/computer',
      '/spellen',
      '/statistieken',
      '/instellingen',
      '/info',
      '/spel/abc',
      '/kamer/BCDF',
      '/wereld/abc',
    ]) {
      expect(isPage(path)).toBe(true)
    }
    for (const path of ['/assets/index.js', '/og-image.png', '/sw.js', '/manifest.webmanifest']) {
      expect(isPage(path)).toBe(false)
    }
  })

  it('are the ones the Worker is woken for, after /api/*', () => {
    expect(worker.env.ASSETS.type).toBe('assets')
    expect(worker.assets.runWorkerFirst).toEqual(['/api/*', ...PAGE_PATHS])
  })
})

describe('the picture of a link', () => {
  it('is named in index.html with its own address, and the title and description around it', () => {
    expect(page).toContain(`<meta property="og:image" content="${SHARE_IMAGE}" />`)
    expect(page).toContain(`<meta name="twitter:image" content="${SHARE_IMAGE}" />`)
    expect(page).toContain('<meta name="twitter:card" content="summary_large_image" />')
    expect(page).toContain('<meta property="og:title" content="Boter, Kaas en Eieren Ultra" />')
  })

  it('gets the whole address in front of it, wherever the page is served', () => {
    for (const origin of [
      'https://tic-tac-toe-ultra.example.workers.dev',
      'https://spel.example',
    ]) {
      const html = withAbsoluteImage(page, origin)
      expect(html).toContain(`<meta property="og:image" content="${origin}/og-image.png" />`)
      expect(html).toContain(`<meta name="twitter:image" content="${origin}/og-image.png" />`)
      expect(html).not.toContain('content="/og-image.png"')
    }
  })
})
