import { bindings, defineConfig, exports } from 'cf/config'

// The game's Worker, read by the Cloudflare plugin (`pnpm dev`, `pnpm build`) and by `cf deploy`.
// The name and the domain come from the environment when CI builds what it deploys, and are fixed in
// the build. Without a name it is never a Worker that people play on.
const name = process.env.WORKER_NAME ?? 'tic-tac-toe-ultra-local'
// Only production has a domain (docs/architecture/ops.md).
const domain = process.env.PRODUCTION_DOMAIN

// A Durable Object class of this Worker.
const durableObject = (exportName: string) => bindings.durableObject({ worker: name, exportName })

export default defineConfig({
  worker: {
    name,
    compatibilityDate: '2026-10-01',
    entrypoint: 'server/index.ts',
    // Said out loud, because a Worker with a domain otherwise has no workers.dev address:
    // installed apps live on that address.
    workersDev: true,
    ...(domain ? { domains: [domain] } : {}),
    // The app is the static files of `pnpm build`; the Worker answers /api/* and the pages of the
    // app, the rest goes to the files, with the page itself for any address the app handles in the
    // browser. The pages come first too, to put the full address of the picture of a link in them.
    assets: {
      notFoundHandling: 'single-page-application',
      // PAGE_PATHS of server/page.ts once more (scripts/page-config.test.ts): a file of the Worker
      // that this one imports, `pnpm dev` can't load.
      runWorkerFirst: [
        '/api/*',
        '/',
        '/samen',
        '/bot',
        '/computer',
        '/spellen',
        '/statistieken',
        '/instellingen',
        '/info',
        '/spel/*',
        '/kamer/*',
        '/huis/*',
        '/wereld/*',
      ],
    },
    env: {
      // Four Durable Object classes: a room of the game, the archive, one object that keeps the
      // finished games of all rooms, a house, where the family meets (docs/architecture/house.md),
      // and a world (docs/architecture/world.md).
      ROOM: durableObject('Room'),
      ARCHIVE: durableObject('Archive'),
      HOUSE: durableObject('House'),
      WORLD: durableObject('World'),
      ASSETS: bindings.assets(),
    },
    // Every Durable Object class that lives, each with its storage (the free plan has SQLite too).
    // Cloudflare compares this with what it has and makes what is new. A class is only ever deleted
    // or renamed by an entry that says so.
    exports: {
      Room: exports.durableObject({ storage: 'sqlite' }),
      Archive: exports.durableObject({ storage: 'sqlite' }),
      House: exports.durableObject({ storage: 'sqlite' }),
      World: exports.durableObject({ storage: 'sqlite' }),
    },
  },
})
