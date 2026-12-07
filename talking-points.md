## Talking points

- shared dependency catalog
- updating dependecies via: `pnpm up -r -i -L`
- VS Code tasks start and seed the local database, build the shared Nuxt layers, and launch the
  backend and frontend dev servers.
- `task-env.sh` selects the Node.js version from `.nvmrc` when `nvm` is available. Otherwise, the
  tasks use the Node.js already on `PATH`. In either case, the script adds pnpm's install
  directories (`$PNPM_HOME/bin` and `$PNPM_HOME`) to `PATH` to support current and older standalone
  pnpm installs
- one consistent node and pnpm version across all apps. specified in root package.json

### GitHub workflows

- **PR checks.** Every PR to `main` uses the shared pnpm lockfile, checks lint and formatting, and
  builds LexAT, Corpus and LexVAD in parallel with their shared Nuxt layers. That catches changes
  that break another app in the workspace.
- **Targeted tests.** Backend changes trigger backend tests, and changes outside the backend trigger
  LexAT’s Playwright suite. A PR that touches both runs both suites. The `Validate` job reports a
  single status for branch protection.
- **Independent deployments.** Seperate deployment Actions for each app

## formatting & linting

- single oxfmt and oxlint config file across entire repo

## roadmap

- complete migration to nuxt ui (only 1 app left) and remove shadcn layer
- improve dockerfile setup & management
- improve onboarding and env file sharing
