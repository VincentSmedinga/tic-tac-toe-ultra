# AGENTS.md

Tic-Tac-Toe Ultra is a game Vincent is building with his family: many players on one big field playing noughts and crosses together, with more shapes than X and O.
Version 1 is plain tic-tac-toe (3×3, two players), built so that a bigger field, more players, "k in a row" and more shapes are configuration and new drawings afterwards.
All product and architecture decisions are in [docs/plan.md](docs/plan.md).
Read it before changing anything substantial, and update it when a decision changes.

This file is the way of working for everyone who changes this repository, people and coding agents alike.
It is loaded into every session, so it stays short: facts about one area go in `docs/architecture/` (see Structure).

## Language

- Code, comments, commit messages, issues and pull requests: English.
- Everything the players see: in the language they chose, Dutch (the first, and the one that is written first), English or Frisian, from the dictionaries in `src/i18n/` and never written in a component.
- Short, friendly sentences.
- A language is only offered once somebody who speaks it has read it (`reviewed` in `src/i18n/language.ts`), see docs/plan.md, Languages.
- Names that people typed are never translated.

## Way of working

- **Planning.** Work is planned as GitHub issues in milestones (`0 · Foundation`, `1 · Playable 3×3`, `2 · Online`, `3 · Big field`, `4 · History`, `5 · Polish`, `6 · Huis`, `7 · Wereld`, `8 · Azië`).
  - Labels: `app` (the frontend), `server` (the room server), `game` (the game engine and rules), `ops` (CI, deploys, tooling), `docs` or `bug`.
  - The [project board](https://github.com/users/VincentSmedinga/projects) "Tic-Tac-Toe Ultra" shows them: add a new issue there too and move it along the Status column (Todo, In Progress, Done).
  - Closed issues and merged pull requests move to Done by themselves.
  - Tick an issue's checkboxes before or right after each item is done, not in a batch later.
  - A pull request says `Closes #n` only when merging it finishes all of that issue's boxes (a box such as "the family tries it" can be ticked afterwards); otherwise it says `Part of #n`.
- **Pull requests only.** Every change goes through a pull request from a branch.
  - `main` only changes by squash-merging a pull request. The first commit, with this documentation, is the one exception.
  - A ruleset on `main` (Settings, Rules) makes a pull request and the `Checks` and `End-to-end` checks a condition for merging, allows squash merges only, and refuses force pushes and deleting `main`. Nobody can bypass it, admins included.
  - The ruleset asks for no approval: Vincent's merge is the approval.
  - A coding agent never merges a pull request, approves one or turns on auto-merge, unless Vincent says so in its session.
    The one exception is the Operator merging a Dependabot update, as the Dependabot line of the profile allows; nobody approves, turns on auto-merge or merges their own pull request.
- **Authors.** A coding agent commits under its own name, with the person who runs it as the committer.
  - It opens its pull requests from Vincent's GitHub account.
  - Claude Code commits as `Claude <noreply@anthropic.com>`, set in `.claude/settings.json`.
- **Branches.** Short and descriptive: `game-engine`, `shape-gallery`.
- **Commits.** Small and focused, one concern each, so the history explains itself.
  - Use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): subject` in the imperative, plus a body that says why.
  - Types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `style`, `build`, `ci`, `chore`.
  - The scope is optional and names the area: `game`, `app`, `server`.
- **Pull request.** A Conventional Commits title (it becomes the squash commit on `main`), a body that says what changes and why, `Closes #n` for finished issues, and the milestone.
  - Fill in the template.
  - Open it as a draft while the work is in progress and mark it ready when it's worth reviewing.
  - A change people see shows one to three screenshots in it, see [ops.md](docs/architecture/ops.md).
- **CI and deploys.** GitHub Actions runs `Checks`, `End-to-end`, `Style guide` and `Deploy` on every pull request; a draft gets the checks but no deploy.
  - The Cloudflare Worker, the preview per pull request, the title check and the ruleset are in [ops.md](docs/architecture/ops.md). Read it before changing a workflow.
- **Keep AGENTS.md current.** A pull request that changes how we work (a convention, a command, a folder, a pattern) updates this file in the same pull request.
  - This file describes what exists: add commands and folders here when they arrive.
  - A new fact about one area goes as a bullet in that area's file in `docs/architecture/`: one fact per bullet, one sentence per line, never a sentence appended to a paragraph.
  - A new area gets a file of its own, with a line under Structure saying when to read it.
  - What the code already says (file and function names) is found with a search and doesn't belong in a file. Keep the rules, constraints and decisions, and name the test that enforces a rule.
  - A product or architecture decision and its reasons go in docs/plan.md.
  - How we work (commits, pull requests, CI) goes here or in `ops.md`.

## Commands

Node 26.12 or newer within 26, and pnpm 12 (a global pnpm: Node no longer ships corepack).

- `pnpm install`: install dependencies.
- `pnpm dev`: start the app and the Worker on http://localhost:5173.
- `pnpm build`: typecheck and build the app and the Worker into `.cloudflare/output/`.
- `pnpm preview`: serve the build (app and Worker) as Cloudflare does.
- `pnpm check`: everything CI checks, except the build: types, lint, formatting and tests.
- `pnpm typecheck`, `pnpm lint` (ESLint: strict type-checked TypeScript, React hooks, a11y), `pnpm format` / `pnpm format:check` (Prettier).
- `pnpm test` / `pnpm test:watch`: Vitest, once or in watch mode.
- `pnpm test:e2e`: build, then two browsers play a game against the build with the real Durable Object (once: `pnpm exec playwright install chromium`).
- `pnpm storybook`: the style guide on http://localhost:6100, with the three looks and light or dark in the toolbar.
- `pnpm build-storybook`: build the style guide into `storybook-static/` (CI does, and deploys it; it is not part of the game).
- `pnpm icons`: make the app icon's files in `public/` again, from the shapes' paths (`scripts/icons.ts`).
- `pnpm world-map`: make the countries, neighbours and map of every world map (Europe, Asia and Eurasia) in `shared/world/` again, from the pinned Natural Earth release it downloads (`scripts/world-map.ts`).
- `node scripts/bot-games.ts`: play games between computers with fixed seeds and print how many were won and drawn, per field, number of players and levels (`--games 20`, `--only 15x15`), or with `--teams` the battles of a world with squires (200 games a row, the attacker first), with `--tools` rows with and without the eraser and the bomb, with `--advice` an attacker of each character against a defender of each (400 games a row, `--only 15x15` for the big field); the results are in `docs/architecture/computer.md`.
- `node scripts/play-style-train.ts`: play bots of every character and level against random opponents and make `shared/play-style-model.ts` again, the tables the card "Zo speel jij" reads a player with; it prints how often eight games name the right character and level (`--games 40`, `--no-write`), see `docs/architecture/computer.md`.

Tests sit next to the code as `*.test.ts(x)`: in `src/` they run in jsdom, in `shared/` and `server/` in Node.

## Structure

- `shared/game/`: the game engine and the computer player, pure TypeScript with no browser or Node APIs, for both the app and the server.
- `shared/`: what the app and the server share: the engine, `protocol.ts` and `house-protocol.ts` (the WebSocket messages, zod), `world-protocol.ts` (the messages of `/api/worlds`), `room.ts`, `house.ts` and `bots.ts`.
- `shared/play-style.ts`: reads a player's character and level from their games, with its tables `play-style-model.ts` (made by `scripts/play-style-train.ts`).
- `shared/world/`: the world mode: the rules of a world, and the countries, neighbours and map of each map, Europe, Asia and Eurasia (made by `scripts/world-map.ts`).
- `src/`: the React app: board, shapes, lobby, replay, statistics, settings, info and the world screen (`src/world/`).
- `server/`: the Worker (`index.ts`) and the rooms, houses, worlds and archive (Durable Objects); the server is authoritative.
- `service-worker/`: the service worker's source and the build step that writes `sw.js`.
- `e2e/`: the Playwright tests, which need the build and a browser.
- `scripts/`: tools: the app icon's files (`icons.ts`), with its test, the games between computers that measure them (`bot-games.ts`, `bot-teams.ts` for battles with squires and `bot-advice.ts` for characters against each other), the tables of the play style (`play-style-train.ts`), and the world's maps (`world-map.ts`).
- `.storybook/`: the style guide's set-up; `src/**/*.stories.tsx` and `src/styleguide/` are its pages.
- `.claude/`: Claude Code's shared settings, the dev servers and the whole commands the Reviewer may run (`reviewer-commands.json`), which count once they are on `main`.
- `docs/`: the plan and decisions; `docs/architecture/` the facts per area; `docs/reference/` source material such as the drawn shapes.

Read the file for the area you work in before changing it:

- [game-engine.md](docs/architecture/game-engine.md): the rules, `shared/`, players as shapes, the analysis of a game.
- [server.md](docs/architecture/server.md): rooms, routes, messages, tokens, the archive, worlds.
- [house.md](docs/architecture/house.md): the house, where the family meets: its server, messages and screen.
- [world.md](docs/architecture/world.md): the world mode: the rules of a world, its three maps (Europe, Asia and Eurasia, which nobody plays on yet) with their countries, neighbours and levels and how they are built, the world screen with its pan and zoom.
- [computer.md](docs/architecture/computer.md): the computer player: its levels, its characters and the game against it.
- [stats.md](docs/architecture/stats.md): the statistics API and the page Statistieken.
- [app.md](docs/architecture/app.md): screens, the router, scrolling between screens, the footer.
- [appearance.md](docs/architecture/appearance.md): looks, light and dark, shape colours and their tests.
- [board.md](docs/architecture/board.md): the board's lines, cells and frame.
- [motion.md](docs/architecture/motion.md): how a shape is written and the rules for any animation.
- [play-mode.md](docs/architecture/play-mode.md): the full screen mode of a game.
- [replay-and-games.md](docs/architecture/replay-and-games.md): the replay, the pages of played games, and the ranks and summary of a game.
- [i18n.md](docs/architecture/i18n.md): texts, languages and formats.
- [pwa.md](docs/architecture/pwa.md): the service worker, icons, the link picture and page addresses.
- [style-guide.md](docs/architecture/style-guide.md): Storybook.
- [ops.md](docs/architecture/ops.md): CI, deploys and pull request screenshots.

## Rules that hold everywhere

- Import the engine from `shared/game/index.ts`; never reimplement a rule in the app or the server.
- The server is authoritative and only sends codes; the app has the words.
- Players' tokens never leave the server and are stored only as hashes.
- The ranks of a game are derived from its `config` and `moves` and never stored or sent (`src/games/GamePage.test.tsx`); nothing of them shows while a game is played.
- The service worker never answers `/api/*` (`service-worker/worker.test.ts`).
- Never put a gap or a border on `.cell` (`Board.test.tsx`, `src/styles/board-lines.test.ts`).
- A shape's colour change must pass `src/styles/palette.test.ts`; run `pnpm icons` after changing a shape or a colour.
- Keep `public/appearance.js` in sync with `look.ts`, `scheme.ts` and `language.ts`.
- A new address goes in the router, in `PAGE_PATHS` and in `runWorkerFirst` (`scripts/page-config.test.ts`).
- A new screen has to look right in all three looks, light and dark, and has component tests in English and Frisian.
- A new part or state that people see gets a story in the same pull request; nothing in the game imports a story.
- An animation uses only transforms, opacity and SVG strokes, and never holds the game up, see [motion.md](docs/architecture/motion.md).

## Roles

The roles (Coordinator, Designer, Analyst, Builder, Reviewer, Researcher and Operator) come from the `roles` plugin.
These are this project's settings.

- **Repository:** `VincentSmedinga/tic-tac-toe-ultra`, public; default branch `main`.
- **Owner on GitHub:** `VincentSmedinga`.
  Pull requests are opened from this account, so no review is requested.
- **Writing to GitHub:** plain `git push` and `gh`.
- **Languages:** code, commits, issues, pull requests and review reports in English; what players see: Language, above.
- **Conventions:** Way of working, above.
- **Ready and done:** Way of working, above.
  Approval line of an issue: "Approved to build on YYYY-MM-DD."
- **Checks:** before a pull request `pnpm check`, plus `pnpm test:e2e` for a change people see.
  CI: [ops.md](docs/architecture/ops.md).
  `pnpm test:e2e` is slow and uses a fixed port, so one runs at a time on a computer.
- **Review checklists:** the pull request template, Rules that hold everywhere, and the area files under Structure for what the change touches.
  Every pull request is reviewed, except the Dependabot updates the Operator merges (see Dependabot).
- **Push and pull request:** the Builder pushes and opens it after the final check, without asking.
- **Merge:** the owner, except the Dependabot updates in the Dependabot line.
- **Planning:** project board 5; milestones, labels and status: Way of working, Planning.
- **Builders at once:** 2, counted over all projects.
- **Designer:** private design canvases (Claude artifacts of the Design type); handover notes in `design-notes/` in this project's Claude Code memory folder, outside the repository.
- **Dependabot:** standing approval: the Coordinator delegates Dependabot's pull requests to the Operator, who merges those the plugin's Dependabot procedure allows.
  Majors, and a minor update from a `0.x` version, go to the owner as an issue; a pull request that changes `pnpm-workspace.yaml` stays open.
  The settings are in `.github/dependabot.yml`.
- **Operator:**
  - environments: production at `https://tttu.nl` and its workers.dev address;
  - deploy: every merge to `main` runs the `Deploy` job of the `CI` workflow, which publishes with `cf deploy` and checks the page and `/api/health` on both addresses; follow it with `gh run list --workflow CI --branch main` and `gh run view`; a deploy that failed on a time-out or a broken connection may be run again once;
  - data commands: none;
  - checks on the site: those of the `Deploy` job;
  - releases and release notes: none;
  - standing approvals: follow the deploys, run a failed deploy again once as above and, when the Coordinator asks, merge Dependabot's pull requests as the Dependabot line says;
  - note for the next Operator: in this project's Claude Code memory folder.
- **Decision log:** [docs/plan.md](docs/plan.md), under the subject it concerns: what was decided, the date, why and the alternatives.
- **Screenshots:** Screenshots in a pull request, in [ops.md](docs/architecture/ops.md).
