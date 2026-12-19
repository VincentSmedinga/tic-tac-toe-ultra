# CI, deploys and pull request pictures

Read this before changing a workflow, a deploy or how a pull request shows screenshots.

## CI (`.github/workflows/ci.yml`)

- It runs on every pull request (a draft gets the checks but no deploy) and on pushes to `main`.
- `Checks`: the Conventional Commits title of the pull request, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm build`.
- `Checks` also fails when the game's build holds any Storybook.
- `End-to-end` (pull requests only): two Chromium browsers play a whole game, a rematch, a dropped connection and a reload against the production build (`e2e/`).
- `Style guide`: builds Storybook and deploys it to an address of its own, see [style-guide.md](style-guide.md).
- `Deploy`: see below.
- The title is checked first and from GitHub as it is now, so after fixing a title, re-run the failed `Checks` job.
- Editing a title also runs the small `Pull request title` workflow (`pr-title.yml`), which isn't required. Keep the pattern of both in sync.
- The repository is public, so Actions minutes are free and everything runs on every pull request.
- Actions are pinned to a commit with the version in a comment.
- Dependabot (`.github/dependabot.yml`) proposes updates of the dependencies and the actions every Monday.
- Its minor and patch updates come in a `production` and a `development` pull request (and `actions` for the workflows), and a major update in its own, except that the majors of Storybook, typescript-eslint and React are grouped.
- Titles read `chore(deps): …` or `chore(deps-dev): …`, so they pass the title check; a new release waits three days (`cooldown`) before it is proposed.
- The Operator squash-merges the minor and patch updates one at a time when the plugin's Dependabot procedure allows it, and follows the deploy of each; the owner merges the rest (the Dependabot line in `AGENTS.md`).
- `pnpm-workspace.yaml` overrides `adm-zip` to `^0.6.1`, because the pinned `mapshaper` asks for a version with security alerts.
  Remove the override once `mapshaper` asks for 0.6.1 or newer itself, and run `pnpm world-map` then (docs/plan.md, Architecture).
- A new check that must pass is added to the ruleset by name.

## Deploys

- The app is a Cloudflare Worker with static assets (`cloudflare.config.ts`, the Worker in `server/index.ts`, built with `@cloudflare/vite-plugin` into `.cloudflare/output/`).
- The Durable Object classes are declared in `exports` of `cloudflare.config.ts`, not by `migrations` (`scripts/page-config.test.ts`); a new class is a new entry there and a binding.
- There is no way back to `migrations`: revert such a change and the deploy fails, so a fix keeps `exports`.
- The name of the Worker and the domain come from `WORKER_NAME` and `PRODUCTION_DOMAIN` when the app is built, and are fixed in the build. Without a name it is `tic-tac-toe-ultra-local`.
- The `Deploy` job therefore builds the commit that `Checks` tested once more, and puts that on Cloudflare with `cf deploy --prebuilt`.
- `wrangler` is still there for the style guide and for deleting previews (`preview-cleanup.yml`).
- A ready pull request is a Worker of its own, `tic-tac-toe-ultra-pr-<number>`; CI comments its address on the pull request, and `preview-cleanup.yml` deletes it when the pull request closes.
- `main` is production, `tic-tac-toe-ultra`, at https://tttu.nl and its workers.dev address.
- Only the deploy of `main` adds the domain, from the repository variable `PRODUCTION_DOMAIN`, as a custom domain in `domains`; a preview is built without it, so it never claims it.
- With the variable empty, production is only on workers.dev.
- `cloudflare.config.ts` says `workersDev: true`, because a Worker with a domain otherwise has no workers.dev address.
- The deploy takes the workers.dev address from the deploy's targets by its `https://`: the domain is a target too, written as `tttu.nl (custom domain)`.
- The token needs Zone · Workers Routes · Edit and Zone · DNS · Edit for tttu.nl for the domain, next to Account · Workers Scripts · Edit.
- The DNS of tttu.nl is on Cloudflare; the registration is at mijn.host, and so are the name servers it points to and DNSSEC.
- After a deploy it checks that the page and `/api/health` answer on the workers.dev address, and for production on the domain too, for up to five minutes, because a new certificate takes a while.
- It is skipped, with a notice, for a draft, for a fork, and until the one-time setup in the README is done.
- `public/_headers` holds the security headers; a full Content-Security-Policy comes with the rooms.

## Screenshots in a pull request

- A change people see shows one to three essential screenshots, on a phone or a tablet, in the light and the dark theme where the theme matters. Never with anything private in them.
- GitHub has no upload for a pull request's body from the command line, so the pictures live on the `pr-screenshots` branch. It holds nothing else and is never merged: one folder per pull request, `pr-<number>/`.
- Add them with a worktree: `git fetch origin pr-screenshots && git worktree add .claude/worktrees/pr-screenshots pr-screenshots`.
- Copy the files into `pr-<number>/`, commit and push.
- Embed them with `![What it shows](https://github.com/VincentSmedinga/tic-tac-toe-ultra/blob/pr-screenshots/pr-<number>/<file>.jpg?raw=true)`.
