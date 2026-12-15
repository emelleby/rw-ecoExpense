# RedwoodJS to CedarJS migration: research and plan

Researched 2026-12-07/08 against primary sources: the npm registry (versions,
`engines`, peer dependencies), `cedarjs/cedar` release notes and source,
cedarjs.com docs, and the Redwood release notes. Section 3 was measured on this
machine (Node 24.1.0).

**Status 2026-12-15:** phases 0 to 2 are done on branch
`claude/project-thread-lf20sf` (Cedar 2.8.1, Node 24, Prisma 6.19, Clerk
React 5, Storybook 8.6). Baseline then: type-check 0 errors, lint 7 errors and
5 warnings, 113 web tests and 325 api tests passing; all unchanged after phase
2. Prisma 6.19 refuses `db push --force-reset` (run by `cedar test api`) from
AI agents unless `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION` carries the
user's consent. Phase 3 (Cedar 3.1.1, Prisma 7.5 with `@prisma/adapter-pg`)
followed on 2026-12-15 with the same results; besides the codemod it needed
`export * from 'api/db/generated/prisma/client.mts'` in `api/src/lib/db.ts`
and `"module": "node20"` in the api and scripts tsconfigs, as in the Cedar
template. On Netlify the functions then failed with `ERR_REQUIRE_ESM` (the
runtime's Node is too old to `require()` the `.mts` client, and
`AWS_LAMBDA_JS_RUNTIME` did not change that); `netlify.toml` now bundles
functions with esbuild (`external_node_modules = ["@cedarjs/api"]`). Phase 4
(Cedar 4.2.0, Vite 7.3, `cedar.toml`, `.cedar/`, shadcn CLI 2.10 instead of
`rw-shad`, `web/components.json`) followed the same day with unchanged gates.
Phase 5 (Cedar 5.0.8: `web/index.html`, mount id `cedar-app`) followed with
unchanged gates. Phase 6 (Cedar 6.0.2: flat `eslint.config.mjs`, `CedarProvider`,
`CedarApolloProvider` from `@cedarjs/web/apollo/CedarApolloProvider`) made
`@cedarjs/api` an ES module, so the Netlify esbuild bundle now includes it too
(`included_files` ships its `package.json` and `dist/index.js` for its
self-lookup). Phase 7 is Cedar 7.2.1 only: correction to section 2.3, v7 does
not require React 19 (`@cedarjs/web` 7.2.1 peers `react` 18.3.1 and the v7
guide lists React 19 under v8), so React 19 moves to the v8 work. Phase 8
(cleanup): `yarn rw`/`yarn redwood` became `yarn cedar` in agent docs, docs,
scripts and `.vscode/launch.json`; `.claude/settings.json` allows the `yarn
cedar` commands; Netlify builds with `yarn cedar deploy netlify`; the inline
`wrap` closures in `Routes.tsx` are typed with `WrapperProps`. Kept on purpose:
`[dev] framework = "redwoodjs"` (Cedar's own Netlify template still writes it),
`REDWOOD_SEED_ARGS` (only our seed script reads it), and the historical
`scripts/prd.txt` and `tasks/`.

## 1. Summary

- RedwoodJS is wound down. The final release, 8.9.0 (2025-10-21), says: "We're
  winding down development of Redwood GraphQL (formerly RedwoodJS) ... actively
  maintained fork over at https://cedarjs.com ... Please migrate if you want
  further security updates, bug fixes and new features."
  ([release](https://github.com/redwoodjs/graphql/releases/tag/v8.9.0))
- CedarJS is that fork. Cedar v1.x is a drop-in replacement for Redwood 8.9
  ("no breaking changes"), so the first hop is a rename of packages and
  imports. ([v1.0.0](https://github.com/cedarjs/cedar/releases/tag/v1.0.0),
  [guide](https://github.com/cedarjs/cedar/blob/main/docs/docs/upgrade-guides/redwood-to-cedar.md))
- Cedar has shipped seven majors in ten months and is on 7.2.0 (2026-12-06).
  v1.x last received a patch in February 2026, so "migrate to Cedar" only means
  something if the app then climbs to v7.
- The climb is where the real work is: Node 24 and Prisma 6 (v2), Prisma 7
  (v3), Vite 7 and `.cedar/` (v4), `index.html` move (v5), flat ESLint config
  and MSW 2 (v6), React 19 (v7).
- For this repo, most breaking changes do not apply (no dbAuth, no Fastify
  server, no mailers, no realtime usage, no custom generator templates). The
  work concentrates in Prisma, Clerk, Storybook, ESLint and React 19.
- Recommendation: do phases 0-2 now (about 2-3 focused days) to get off the
  unmaintained framework, then one major at a time to v7. Budget a separate
  ESM conversion for v8, which is already publishing canaries and is planned
  to be ESM-only.

## 2. Research findings

### 2.1 Status

| Item | Finding | Source |
| --- | --- | --- |
| Redwood | Final release 8.9.0 on 2025-10-21; project in wind-down | [release](https://github.com/redwoodjs/graphql/releases/tag/v8.9.0) |
| Cedar v1 | 1.0.0 on 2025-11-17; latest 1.1.2 on 2026-02-08; "no breaking changes between RedwoodJS v8.9.0 and Cedar v1.0.0" | [release](https://github.com/cedarjs/cedar/releases/tag/v1.0.0), npm `@cedarjs/core` |
| Cedar latest | 7.2.0 on 2026-12-06; `8.0.0-canary.*` published daily (3787 on 2026-12-08) | npm `@cedarjs/core` |
| Cadence | v2 2025-11-28, v3 2026-03-23, v4 2026-04-12, v5 2026-07-10, v6 2026-08-23, v7 2026-09-26: a new major every 1-3 months | npm |
| Support policy | None found. Patch lines: 5.0.8 and 6.0.2 (2026-09-07), 7.2.0 (2026-12-06) | npm |
| Upgrade guides | Docs only have guides for v6 and v7 plus Redwood-to-Cedar. v2-v5 breaking changes are documented only in the GitHub release notes | [docs index](https://cedarjs.com/docs/upgrade-guides), repo tags v2.8.1 to v5.0.8 |

### 2.2 Version ladder

Latest patch of each line as of 2026-12-08 (npm):

| Line | Target | First release | Latest patch | Headline change |
| --- | --- | --- | --- | --- |
| Redwood | 8.6.1 (this repo) | 2025-04-03 | 8.9.0 (2025-10-21) | none between 8.6.1 and 8.9.0 that break |
| Cedar v1 | 1.1.2 | 2025-11-17 | 2026-02-08 | drop-in for Redwood 8.9 |
| Cedar v2 | 2.8.1 | 2025-11-28 | 2026-03-25 | Node 24 only, Prisma 6, Clerk v5, Storybook 8 |
| Cedar v3 | 3.1.1 | 2026-03-23 | 2026-04-08 | Prisma 7 |
| Cedar v4 | 4.2.0 | 2026-04-12 | 2026-05-13 | Vite 7, `.cedar/` directory |
| Cedar v5 | 5.0.8 | 2026-07-10 | 2026-09-07 | `web/index.html`, generator templates removed |
| Cedar v6 | 6.0.2 | 2026-08-23 | 2026-09-07 | flat ESLint config, MSW 2, ESM-only packages |
| Cedar v7 | 7.2.0 | 2026-09-26 | 2026-12-06 | React 19 required |

The Redwood 8.9.0 step is not required. Cedar's guide replaces the pinned
`@redwoodjs/*` versions directly with `@cedarjs/*` 1.x, and nothing breaking
landed in Redwood 8.7 to 8.9 (8.7.0 is identical to 8.6.3; 8.8.x and 8.9.0 are
fixes and dependency bumps). ([8.8.0](https://github.com/redwoodjs/graphql/releases/tag/v8.8.0),
[8.9.0](https://github.com/redwoodjs/graphql/releases/tag/v8.9.0))

### 2.3 Breaking changes by major

**Redwood to Cedar v1** ([guide](https://github.com/cedarjs/cedar/blob/main/docs/docs/upgrade-guides/redwood-to-cedar.md),
[v1.0.0](https://github.com/cedarjs/cedar/releases/tag/v1.0.0))

- No breaking changes versus Redwood 8.9.0.
- Requires Node 20.19 or newer.
- Rename packages in all three `package.json` files, `yarn install`, commit,
  then replace `@redwoodjs` with `@cedarjs` everywhere and
  `storybook-framework-redwoodjs-vite` with `storybook-framework-cedarjs`.
- Delete everything inside `.redwood/` except `README.md`, then `yarn install`
  and `yarn cedar build`.
- Recommended: `web/vite.config.ts` becomes `import { cedar } from '@cedarjs/vite'`
  and `plugins: [cedar()]` (named import instead of default).
- The guide warns that `yarn.lock` may need manual editing.

**v2** ([release](https://github.com/cedarjs/cedar/releases/tag/v2.0.0))

- Node 24 is the only supported Node version; update `engines` and the
  deployment environment.
- Prisma 5.20 to 6.19. Remove the `"prisma"` key from the root `package.json`
  and create `api/prisma.config.cjs` (schema path, migrations path, seed
  command).
- Clerk Core 2 and Clerk React v5: the `frontendApi` prop on `<ClerkProvider>`
  is gone; `CLERK_FRONTEND_API_URL` and `CLERK_FRONTEND_API` are no longer
  read (only `CLERK_PUBLISHABLE_KEY`); `CLERK_API_KEY` is no longer read on
  the api side.
- Clerk api side moves from the end-of-life `@clerk/clerk-sdk-node` to
  `@clerk/backend`. The deprecated rate-limited `authDecoder` is removed.
  `clerkAuthDecoder` (JWT) is unaffected and is the only decoder exported.
- Storybook 7 to 8. Remove the root `resolutions` entry that points
  `@storybook/react-dom-shim` at the tarball on `verdaccio.tobbe.dev`.
- Fastify v4 to v5 (serverful deployments only).
- dbAuth: `cookieName()` renamed to `generateCookieName()`.
- `yarn cedar upgrade` asks for confirmation (`--yes` to skip).
- Custom generator template directories `api/generators/` and
  `web/generators/` deprecated (removed in v5).

**v3** ([release](https://github.com/cedarjs/cedar/releases/tag/v3.0.0))

- Prisma 7. `yarn cedar upgrade`, then
  `yarn dlx @cedarjs/codemods prisma-v7`.
- `generator client` becomes `prisma-client` with output
  `api/db/generated/prisma`; the `url` line leaves `schema.prisma` and goes to
  `prisma.config.cjs` as `datasource: { url: env('DATABASE_URL') }`.
- `api/src/lib/db.ts` uses a driver adapter (`@prisma/adapter-pg` for
  PostgreSQL). Types previously imported from `@prisma/client` are imported
  from `src/lib/db`; the codemod rewrites those imports.
- `allowImportingTsExtensions` is added to the tsconfigs.
- Prisma 7 changes SSL certificate validation; flagged in the release notes as
  easy to be caught out by. ([Prisma v7 guide](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7))
- Babel target Node 24; `core-js` polyfills removed.
- `cedar exec` passes only real script arguments (first positional argument
  index changes).

**v4** ([release](https://github.com/cedarjs/cedar/releases/tag/v4.0.0))

- Vite 5 to 7.
- Generated files default to a top-level `.cedar/` directory instead of
  `.redwood/`. `.redwood/` still works but is slated for removal.
- `rw-gen` binary renamed to `cedar-gen`; `REDWOOD_ENV_FILES_LOADED` renamed
  to `CEDAR_ENV_FILES_LOADED`.

**v5** ([release](https://github.com/cedarjs/cedar/releases/tag/v5.0.0))

- `web/src/index.html` moves to `web/index.html`.
- `api/generators/` and `web/generators/` removed; use `generatorTemplates/`.
- `RWJS_DELAY_RESTART` removed (renamed `CEDAR_DELAY_API_RESTART`).
- `ctx.query` in the new `handleRequest`-style functions is a
  `URLSearchParams`. Legacy `handler` functions are not affected.
- `RedwoodGraphQLError` renamed `CedarGraphQLError`; old name kept as alias.
- Default mount element id is `cedar-app`; `redwood-app` still supported.
- npm and pnpm support, and "universal deploy" for Netlify and Vercel, ship
  behind flags. Classic Netlify deploys are unchanged.

**v6** ([guide](https://cedarjs.com/docs/upgrade-guides/cedar-v6/),
[release](https://github.com/cedarjs/cedar/releases/tag/v6.0.0))

- Legacy ESLint config (`.eslintrc.js` or `eslintConfig` in `package.json`)
  removed. Flat config (`eslint.config.mjs`) is mandatory and has no codemod.
- `@cedarjs/core` no longer pulls in `@cedarjs/eslint-config`; hand-migrated
  apps must add it explicitly.
- `@cedarjs/testing` uses MSW 2 and no longer depends on `whatwg-fetch`.
  Cedar's own mocking API (`mockGraphQLQuery`, `mockCurrentUser`, Cell
  `.mock.ts`) is unchanged. Custom `web/jest.config.js` files must not override
  `testEnvironment` or `transformIgnorePatterns`.
- `web/babel.config.js` no longer used by Vite; custom Babel plugins go
  through the `cedar()` plugin's `babel` option.
- Web dev server no longer injects a `Buffer` polyfill.
- `cedar console` removed (`yarn dlx @cedarjs/console`).
- All `@cedarjs/*` packages ESM-only except `prerender`, `testing`,
  `project-config`. Standard CJS projects are not affected.
- `GraphQLHooksProvider` and the ambient global types
  (`QueryOperationResult`, `MutationOperationResult`,
  `GraphQLQueryHookOptions`, `GraphQLMutationHookOptions`,
  `GraphQLOperationVariables`) removed.
- `getCommonPlugins()` removed from `@cedarjs/babel-config`.
- `cedar serve api --ud` binds to all interfaces by default.
- Vitest 4 for ESM projects only.

**v7** ([guide](https://cedarjs.com/docs/upgrade-guides/cedar-v7/),
[release](https://github.com/cedarjs/cedar/releases/tag/v7.0.0))

- React 19 required. The guide says to upgrade React 19 while still on v6,
  verify, then run `yarn cedar upgrade`.
- Storybook `legacyRootApi` option removed.
- The web build compiles JSX only in `.jsx` and `.tsx` files; the pre-upgrade
  check lists offending `.js` files.
- ESLint parses `.js` and `.jsx` with typescript-eslint; lint findings can
  shift slightly.
- `cedar test api` refuses to reset a database that is the same as
  `DATABASE_URL`.
- `createGraphQLYoga` renamed `createGraphQLServer`; `URL_file` renamed
  `URL_fromFile`; `yarn cedar setup tsconfig` and `yarn cedar ts-to-js`
  removed.
- OpenTelemetry SDK 2, `redis` v6, Nodemailer 9, MJML 5 (only if those
  features are used).

### 2.4 Config, CLI and naming compatibility

| Topic | Finding | Source |
| --- | --- | --- |
| Config file | `cedar.toml` is the documented name; `redwood.toml` is still accepted ("the project config file (cedar.toml or redwood.toml)") | [project-config `config.ts`](https://github.com/cedarjs/cedar/blob/main/packages/project-config/src/config.ts) |
| Generated dir | `.cedar/` is the default since v4; `.redwood/` still supported | v4 release |
| CLI binaries | `@cedarjs/cli` 7.2.0 ships `cedar`, `cedarjs` and legacy `rw`, `redwood`, so `yarn rw ...` keeps working | npm |
| `cedar upgrade` | Bumps `@cedarjs/*` packages, asks for confirmation (`--yes` in automation), `--dry-run`/`-d`, `--tag`/`-t` with `rc`, `canary`, `latest`, `next`, a version or a major number | [CLI reference](https://cedarjs.com/docs/cli-commands) |
| Codemods | Only `move-generator-templates` (v2.3) and `prisma-v7` (v3) exist for Cedar majors; everything else is manual | repo `packages/codemods/src/codemods` |
| `cedar test` | Same defaults as `rw test`: `--watch` and `--db-push` are true. Pass `--watch=false` outside a TTY | CLI reference |
| `cedar type-check` | Same command name as Redwood 8 | CLI reference |
| Web env vars | `REDWOOD_ENV_` prefix and `includeEnvironmentVariables` unchanged | [Environment Variables](https://cedarjs.com/docs/environment-variables) |
| Renamed exports | `RedwoodProvider` to `CedarProvider`, `RedwoodApolloProvider` to `CedarApolloProvider`, `RedwoodError` to `CedarError`, `RedwoodLoggerOptions` to `CedarLoggerOptions`: old names kept as deprecated aliases | v6 guide |

### 2.5 Runtime and dependency requirements

| Requirement | v1 | v2 | v3 to v6 | v7 |
| --- | --- | --- | --- | --- |
| Node | 20.19+ | 24 only | 24 (`engines: >=24` from v3) | 24 |
| React | 18.3.1 | 18.3.1 | 18.3.1 (19 works on v6) | 19 |
| Prisma | 5.20 | 6.19 | 7 | 7 |
| Vite | 5 | 5 | 7 (from v4) | 7 |
| Test runner (CJS project) | Jest 29 | Jest 29 | Jest 29 | Jest 29 |
| MSW | 1.3.5 | 1.3.5 | 2.15 from v6 | 2.15 |
| ESLint | 8.57.1 | 8.57.1 | 8.57.1, flat config only from v6 | 8.57.1, flat config only |
| Storybook | 7.6.20 | 8.6.x | 8.6.x | 8.6.19 |

Sources: npm manifests for `@cedarjs/core`, `@cedarjs/testing`,
`@cedarjs/eslint-config`, `storybook-framework-cedarjs`; v2 and v7 release
notes. A CommonJS project (no `"type": "module"`) stays supported through v7
and keeps Jest; Vitest is for ESM projects.

Netlify: Node 24 is the default for new sites since 2026-07-07 and is
selectable for existing ones with `NODE_VERSION`.
([Netlify changelog](https://www.netlify.com/changelog/2026-07-07-nodejs-24-default-new-sites/),
[docs](https://docs.netlify.com/build/configure-builds/manage-dependencies/))

### 2.6 Ecosystem packages

| Package | Finding | Source |
| --- | --- | --- |
| Clerk web | `@cedarjs/auth-clerk-web` peer: `@clerk/clerk-react` 4.32.4 on v1, 5.61.2 on v2, 5.61.3 on v3 to v7 | npm |
| Clerk api | `@cedarjs/auth-clerk-api` depends on `@clerk/clerk-sdk-node` 4.13.21 on v1, `@clerk/backend` 1.34.0 from v2. Exports only `clerkAuthDecoder` | npm tarballs v2.8.1, v7.2.0 |
| Clerk setup | `yarn cedar setup auth clerk`; `cedar.toml` lists `CLERK_PUBLISHABLE_KEY` in `includeEnvironmentVariables` | [docs](https://cedarjs.com/docs/auth/clerk) |
| Studio | `@cedarjs/studio` exists (latest 2.0.1, 2026-01-08); `yarn cedar studio` installs it on demand | [docs](https://cedarjs.com/docs/studio), npm |
| Realtime | `@cedarjs/realtime` exists through v7 (peer `ioredis`) | npm |
| Netlify | `yarn cedar setup deploy netlify`; the docs warn against building with the Netlify CLI because of Prisma binary targets. Universal deploy is flagged | [docs](https://cedarjs.com/docs/deploy/netlify) |
| Storybook | `yarn cedar storybook` installs `storybook-framework-cedarjs` on demand | [docs](https://cedarjs.com/docs/storybook) |
| `rw-shad` | Latest 2.4.1 (2024-11-11). No mention of Cedar; it refuses to run without `redwood.toml` and depends on `@redwoodjs/cli-helpers` 5.4.3 plus a tarball on `verdaccio.tobbe.dev`. `cedar-shad` 0.1.0 (2025-07-03) exists but is unproven | npm |
| Reference app | The v7.2.0 template shows the target shape: `cedar.toml`, `eslint.config.mjs`, `web/index.html`, `api/prisma.config.cjs`, `api/src/lib/db.ts` with a driver adapter, `.cedar/types` in the tsconfigs | [template](https://github.com/cedarjs/cedar/tree/v7.2.0/packages/create-cedar-app/templates/ts) |

### 2.7 What is coming in v8

- The v7.0.0 release text lists the larger changes planned for v8: "ESM-only
  projects, React 19 and Apollo Client 4". The v7 upgrade guide makes React 19
  a v7 requirement, so that part of the list is stale and ESM-only projects
  plus Apollo Client 4 are what remains.
  ([release](https://github.com/cedarjs/cedar/releases/tag/v7.0.0))
- v7.1.0 exports `WrapperProps` from `@cedarjs/router` so layouts can be typed
  ahead of v8, where "every component in `wrap` gets exactly `WrapperProps`"
  and prop forwarding is removed. ([releases](https://github.com/cedarjs/cedar/releases))

### 2.8 Not verified

- Whether Cedar v1 runs on Node 24.1.0. v1 documents Node 20.19+; v2 is where
  Node 24 became the supported version.
- How Cedar chooses `.cedar/` versus `.redwood/` for an app that still has
  both `redwood.toml` and a `.redwood/` directory, and whether
  `yarn cedar upgrade` rewrites tsconfig paths or moves `index.html`.
- Whether the upstream `shadcn` CLI works unchanged against this repo's
  `web/config/components.json`.
- How long the migration took other teams. The effort numbers in section 5
  are my estimates from the audit below.

## 3. EcoExpense audit (2026-12-08)

### 3.1 Current state

| Area | Finding |
| --- | --- |
| Framework | RedwoodJS 8.6.1 in all three `package.json` files |
| References | 189 files, 363 occurrences of `@redwoodjs` (137 files in `web/src`, 26 in `api/src`, 9 in `web/scaffold`, rest config) |
| Direct packages | root: `core`, `project-config`, `cli-storybook-vite`, `auth-clerk-setup`, `realtime`, `studio` (12). api: `api`, `graphql-server`, `auth-clerk-api`. web: `web`, `router`, `forms`, `auth-clerk-web`, `vite` |
| Unused packages | `@redwoodjs/realtime` and `@redwoodjs/studio` are declared but never imported. `studio` is the only reason `better-sqlite3` is stubbed with the `empty-package` portal |
| Key versions | Prisma 5.20.0, React 18.3.1, TypeScript 5.6.2, Vite 5.4.16, Jest 29.7.0, MSW 1.3.4, Storybook 7.6.20, ESLint 8.57.1, `@clerk/clerk-react` 4.32.5, `@clerk/express` ^1.3.18 |
| Node | `engines` pins `=20.x`; Netlify builds with `NODE_VERSION = "20"`; this machine has 24.1.0 and nvm |
| Config names | `redwood.toml`; `.redwood/types` referenced by `web/tsconfig.json`, `api/tsconfig.json`, `scripts/tsconfig.json`; `.gitignore` lists `.redwood/*` |
| Redwood-named code | `RedwoodProvider` and `RedwoodApolloProvider` in `web/src/App.tsx`; `process.env.REDWOOD_ENV_GOOGLE_MAPS_API_KEY` in `ProfileCell.tsx` (still valid on Cedar); `REDWOOD_SEED_ARGS` is a project-defined variable |
| Clerk | `clerkAuthDecoder` (the JWT decoder) in `api/src/functions/graphql.ts` and `flightEmissions.ts`; `web/src/auth.tsx` falls back to a `frontendApi` option from `CLERK_FRONTEND_API_URL`; `clerkClient` from `@clerk/express` in `api/src/services/onboarding` and `scripts/backfillRolesFromClerk.ts` |
| Prisma | Standard `prisma-client-js` generator, PostgreSQL, no preview features. 19 api files import from `@prisma/client` |
| Storybook | 25 stories; `web/.storybook/main.ts` uses the Redwood framework package; root `resolutions` pins the `verdaccio.tobbe.dev` shim tarball |
| ESLint | Legacy `eslintConfig` field in `package.json`; `@redwoodjs/eslint-config` is only a transitive dependency |
| Tests | api: 14 test files and 11 scenario files; web: 33 test files and 8 mocks. `web/jest.config.js` only adds a `setupFilesAfterEnv` file |
| Functions | `graphql.ts` and `flightEmissions.ts`, both legacy Lambda-style handlers |
| Working tree | Active: 62 commits in the first week of December and several feature branches (for example `auth-phase-2b`) |

### 3.2 Baseline gates (Node 24.1.0, measured 2026-12-07)

| Gate | Result |
| --- | --- |
| `yarn rw build` | passes |
| `yarn rw test web --watch=false` | passes, 33 suites, 95 tests |
| `yarn rw type-check` | fails: 167 errors (93 web in 29 files, 74 api in 19 files) |
| `yarn rw lint --fix=false` | fails: 123 errors, 478 warnings |
| `yarn rw test api` | not run; it syncs the test database by default |

Typecheck and lint cannot be used as pass/fail gates until the existing debt
is cleared. Compare error lists against a snapshot instead.

### 3.3 Exposure to each major's breaking changes

| Change | Applies here | Work |
| --- | --- | --- |
| v1 package rename | yes | mechanical, 189 files |
| v2 Node 24 | yes | `engines`, `netlify.toml`; local Node is already 24 |
| v2 Prisma 6 | yes | `api/prisma.config.cjs`, remove `prisma` key from `package.json` |
| v2 Clerk v5 | yes | drop the `frontendApi` fallback in `web/src/auth.tsx`; bump `@clerk/clerk-react` |
| v2 Storybook 8 | yes | `web/.storybook/main.ts`, 25 stories, remove shim resolution |
| v2 Fastify, dbAuth | no | |
| v3 Prisma 7 | yes | codemod plus `@prisma/adapter-pg`; verify SSL against the hosted database |
| v3 `cedar exec` arguments | no | `scripts/seed.ts` reads an env variable, not positional arguments |
| v4 Vite 7 | low | `web/vite.config.ts` is minimal |
| v4 `.cedar/`, `cedar.toml` | yes | 3 tsconfigs, `.gitignore`; breaks `rw-shad` |
| v5 `index.html` move | yes | one file, only an absolute favicon path |
| v5 generator templates | no | no `api/generators` or `web/generators` |
| v6 flat ESLint | yes | new `eslint.config.mjs`, add `@cedarjs/eslint-config` |
| v6 MSW 2 | low | no direct `msw` or `whatwg-fetch` imports |
| v6 Buffer polyfill, babel config, ambient types | no | none found in `web/src` |
| v7 React 19 | yes | code exposure is small: 93 `forwardRef` uses (shadcn), no function `defaultProps`, no `useRef()` without argument, no `ReactDOM.render`. Dependency bumps: `@testing-library/react` 14 (React 18 only), `react-day-picker` 8.10.1, `cmdk` 1.0.0 |
| v7 JSX in `.js` | no | one `.js` file, no JSX |
| v7 `cedar test api` guard | check | `.env.test` defines `TEST_DATABASE_URL`; confirm it is a different database from `DATABASE_URL` |
| v8 `wrap` props | later | 7 inline closures in `web/src/Routes.tsx` spread route props into layouts |

## 4. Migration plan

### Rules for every phase

- One short-lived branch per phase, merged within a day or two, because
  `development` is busy. One commit per logical step so any hop can be reverted.
- No database migrations are involved; rollback is a revert plus a redeploy of
  the previous Netlify deploy.
- Gates after every phase, compared with the phase 0 snapshot:
  - `yarn cedar build` passes.
  - `yarn cedar test web --watch=false` passes with the same or more tests.
  - `yarn cedar test api` is at least at baseline.
  - `yarn cedar type-check` and `yarn cedar lint --fix=false` show no new errors.
  - Manual smoke test on a Netlify preview: Clerk sign-in, create and edit an
    expense, receipt upload (GCS signed URL), receipt preview (pdfjs), flight
    emissions proxy, profile page with the map.
- Verify the api side on each phase where Prisma or Clerk changes.

### Phase 0: baseline (half a day)

1. Commit or stash the in-progress work so the tree is clean.
2. Record snapshots: build, web tests, `yarn rw type-check`, `yarn rw lint --fix=false`,
   and the api tests against `TEST_DATABASE_URL`.
3. Optionally clear the 167 type errors now. Every later phase is easier to
   verify if `type-check` can become a real gate.

### Phase 1: Redwood to Cedar 1.1.2 (half a day)

1. In the three `package.json` files, replace the pinned `@redwoodjs/*`
   entries with `@cedarjs/*` at `1.1.2`. Remove `@redwoodjs/realtime` and
   `@redwoodjs/studio` (the studio pin `"12"` does not match the guide's
   pattern). Drop the `better-sqlite3` resolution and the `empty-package`
   directory once nothing depends on it.
2. `yarn install`. Commit as a checkpoint.
3. Replace `@redwoodjs` with `@cedarjs` and `storybook-framework-redwoodjs-vite`
   with `storybook-framework-cedarjs` in every tracked file except
   `yarn.lock`. Check with `git grep -n redwood`.
4. `web/vite.config.ts`: named `cedar` import.
5. Delete everything in `.redwood/` except `README.md`.
6. `yarn install`, `yarn cedar build`, gates, deploy preview, commit.
7. Keep the `verdaccio.tobbe.dev` shim resolution for now; Storybook stays on
   7.6.20 until v2.

### Phase 2: Cedar 2.8.1 (1 to 2 days)

1. `yarn cedar upgrade -t 2`, then:
   - `engines.node` to `=24.x`; `NODE_VERSION = "24"` in `netlify.toml`.
   - Remove the `prisma` key from the root `package.json` and add
     `api/prisma.config.cjs` with `schema`, `migrations.path` and the seed
     command `yarn cedar exec seed`.
   - `@clerk/clerk-react` to 5.x in `web/package.json`; in `web/src/auth.tsx`
     delete the `frontendApi` branch and use the publishable key only.
   - Remove the `@storybook/react-dom-shim` resolution; update
     `web/.storybook/main.ts` per the Storybook 8 migration guide.
2. `yarn install`, `yarn cedar prisma generate`, gates, verify the api tests
   and the database connection on the Netlify preview, commit.

This is the first checkpoint worth deploying to production.

### Phase 3: Cedar 3.1.1 (1 to 2 days)

1. `yarn cedar upgrade -t 3`, then `yarn dlx @cedarjs/codemods prisma-v7`.
2. Review what the codemod did to `schema.prisma`, `prisma.config.cjs`,
   `api/src/lib/db.ts` and the 19 `@prisma/client` imports. For PostgreSQL,
   `db.ts` uses `@prisma/adapter-pg`; add `@prisma/adapter-pg` and `pg` to
   `api/package.json` if the codemod did not.
3. `yarn install`, `yarn cedar prisma generate`, `yarn cedar lint --fix`.
4. Check the database connection from the Netlify preview. Prisma 7 validates
   SSL certificates differently, which matters for hosted PostgreSQL.
5. Gates, commit.

### Phase 4: Cedar 4.2.0 (half a day to a day)

1. `yarn cedar upgrade -t 4`; check the web build and Storybook on Vite 7.
2. Replace `rw-shad` before the next step, because it refuses to run without
   `redwood.toml`. `web/config/components.json` is in the standard format, so
   `npx shadcn@latest add <component>` from `web/` should work; try it once
   and update the agent instruction files that say "always use rw-shad".
3. As one atomic step: `git mv redwood.toml cedar.toml`, replace `.redwood/`
   with `.cedar/`, update `.redwood/types` to `.cedar/types` in the three
   tsconfigs, and update `.gitignore`. Rename `graphql.config.js` to
   `graphql.config.cjs` to match the template.
4. Confirm generated types land in `.cedar/types` and that `type-check` error
   counts did not jump (a jump means the tsconfig no longer sees generated
   types). Gates, commit.

### Phase 5: Cedar 5.0.8 (half a day)

1. `yarn cedar upgrade -t 5`.
2. `git mv web/src/index.html web/index.html`.
3. Gates, commit. Leave universal deploy (`--ud`) alone; it is flagged.

### Phase 6: Cedar 6.0.2 (about a day)

1. `yarn cedar upgrade -t 6`.
2. Create `eslint.config.mjs`:

   ```js
   import cedarConfig from '@cedarjs/eslint-config'

   export default await cedarConfig()
   ```

   Add `@cedarjs/eslint-config` as a root devDependency and delete the
   `eslintConfig` field from `package.json`.
3. Run `yarn cedar storybook` once so the MSW 2 worker script is regenerated,
   then check the 25 stories.
4. Re-snapshot lint results; the flat config and rule set differ from the
   baseline. Gates, commit.

### Phase 7: React 19, then Cedar 7.2.0 (2 to 4 days)

1. Still on v6: `react` and `react-dom` to 19.2.3, `@types/react` and
   `@types/react-dom` to 19. Bump `@testing-library/react` to 16,
   `react-day-picker` and `cmdk` to versions that accept React 19.
2. Run the React codemods from the v7 guide:

   ```bash
   npx codemod@latest react/19/migration-recipe
   npx types-react-codemod@latest preset-19 ./web/src
   ```

3. Gates, manual smoke test of every form and dialog, commit.
4. `yarn cedar upgrade -t 7`. Gates, commit, deploy.

### Phase 8: cleanup (half a day)

- Commands and names in `AGENTS.md`, `CLAUDE.md`, `.cursorrules`,
  `.clinerules`, `.augment-guidlines`, `memory-bank/techContext.md`,
  `docs/*.md`, `README.md`, `.vscode/launch.json`: `yarn rw` to `yarn cedar`,
  `redwood.toml` to `cedar.toml`, framework name.
- `.claude/settings.json` allowlist: add `Bash(yarn cedar *)` entries next to
  the `yarn rw` ones.
- `netlify.toml`: `yarn cedar deploy netlify`; review `[dev] framework`.
- Optional renames while aliases still exist: `RedwoodProvider` to
  `CedarProvider`, `RedwoodApolloProvider` to `CedarApolloProvider`,
  `REDWOOD_SEED_ARGS` to `CEDAR_SEED_ARGS`.
- Type the 7 inline `wrap` closures in `web/src/Routes.tsx` with `WrapperProps`
  to prepare for v8.

## 5. Effort estimate

| Phase | Focused days |
| --- | --- |
| 0 baseline | 0.5 |
| 1 Cedar v1 | 0.5 |
| 2 Cedar v2 | 1 to 2 |
| 3 Cedar v3 | 1 to 2 |
| 4 Cedar v4 | 0.5 to 1 |
| 5 Cedar v5 | 0.5 |
| 6 Cedar v6 | 1 |
| 7 React 19 and Cedar v7 | 2 to 4 |
| 8 cleanup | 0.5 |
| Total | 7.5 to 12 |

Estimates assume the smoke tests are done by hand and the api tests run
against a real test database. Clearing the existing type and lint debt is not
included.

## 6. Risks and open questions

1. **Moving target.** A new major every 1 to 3 months. v8 canaries are already
   publishing, and v8 is planned to be ESM-only with Apollo Client 4. This
   repo is CommonJS, so an ESM conversion is a separate project after v7.
2. **Two Prisma majors in a row.** Prisma 5 to 6 to 7 changes how the client is
   generated and connected. The 14 api test suites and a preview deploy are
   the safety net. Check SSL handling against the production database host
   before promoting phase 3.
3. **Weak gates.** With 167 type errors and 123 lint errors today, regressions
   can hide in the noise. Snapshots per phase are the minimum; clearing the
   debt first is better.
4. **Bus factor.** Cedar is maintained by a small group led by one person and
   the `rw-shad` and Storybook shim tooling also depend on that person's
   private registry. Removing those dependencies (phases 2 and 4) reduces the
   exposure.
5. **`rw-shad`.** Unmaintained since 2024-11 and incompatible with a project
   without `redwood.toml`. Switch to the upstream shadcn CLI.
6. **Open questions** are listed in section 2.8.
