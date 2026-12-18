# Performance audit: findings, fixes, next scan

Quick-mode audit (source only, nothing measured) of the web frontend and the API calls it makes. Every item is *potential impact* until a trace says otherwise. Persona: `.claude/agents/web-performance-auditor.md`; method: `.claude/skills/performance-optimization`.

## Fixed

| # | Finding | Change | Status |
|---|---|---|---|
| 1 | `getCurrentUser` hit the DB on every GraphQL request | `api/src/lib/currentUserCache.ts`: per-process cache, 10 s TTL, keyed by Clerk id, failures never cached. `db.ts` extension clears it on any write to `User`, `Membership` or `Organization`. Off under `NODE_ENV=test`. | Done, tests pass (2026-12-18) |
| 2 | Dashboard ran 6 DB reads one after another | `api/src/services/dashboard/dashboard.ts`: the 6 independent reads are now one `Promise.all` | Done, tests pass (2026-12-18) |
| 3 | `Expense.category/trip/receipt` resolvers re-queried each row although `expenses()` had already loaded `Trip`/`Receipt` | `api/src/services/expenses/expenses.ts`: resolvers use an included relation when present (`included()`); `expenses()` also includes `category`; dropped the per-row `console.log` | Done, measured |

Known ceiling of #1: other serverless instances see a membership change (removal, deactivation, org switch) up to 10 s late. Same-instance writes are immediate. Per the ADR, roles live in the database, so if 10 s is too long for revocation, drop the TTL or move to a shared cache.

Verified 2026-12-18: `lib/auth.test.ts` and `services/dashboard` pass (11/11). There is no separate authz test file; `auth.test.ts` covers it.

    yarn cedar test api --no-watch --testPathPattern="lib/auth.test|services/dashboard"

Test DB `P1001` when the tests were first tried: transient. Minutes later DNS (IPv6 only), TCP 5432 and HTTPS to Neon all worked. Cause unconfirmed; the likely one is a suspended Neon compute waking up on the first connection, which would also slow the first request real users make after idle. Check this in the deep scan (step 4) by timing the first connect after idle against later ones. If confirmed, options are a longer Neon autosuspend delay or keeping the compute warm.

## Production (ecoexpense.app, 2026-12-18, before these fixes are deployed)

Root cause of "slow fetch": **the Netlify function runs in Ohio (`cmh`, Netlify's default for new sites), the Neon database is in Frankfurt.** Every DB round trip crosses the Atlantic: ~100 ms from the function, against ~23 ms from a dev machine in Norway. The code issues several round trips per request, so it multiplies.

| Request (median of 8–10) | Prod | Local dev → same Neon region |
|---|---|---|
| Static page (Oslo → Cloudflare → Netlify) | 204 ms | – |
| GraphQL `{ __typename }`, signed out (no DB) | 299 ms | – |
| Same, signed in (only the user lookup) | 583 ms | – |
| `myMemberships` | 771 ms | 119 ms (51 ms with cache) |
| `dashboard` | 1539 ms | 316 ms (96 ms with fixes) |

Page `/home`, warm: data done at 4.6 s (DashboardQuery 3.3 s, MyMemberships 1.8 s, while 4 queries share the function). First load: 6.4 s. The production API is still the Redwood build (no `cedar { currentUser }`).

Saving an expense (`/expenses/new`, one real expense with a receipt, recorded in the browser):

| Step | Time |
|---|---|
| Open form: `NewExpenseFormData` | 1690 ms |
| Currency change: frankfurter.dev rate | 12 ms |
| Upload: `CreateUploadUrlMutation` (signing is local, so this is auth lookup + likely a cold instance) | 1933 ms |
| Upload: PUT to GCS | 138 ms |
| **Save click → `CreateExpenseMutation`** | **3531 ms** |
| Redirect to `/expenses`: `FindExpenses` refetch | 1703 ms |
| **Click Save → list shown** | **~5.3 s** |

`createExpense` makes roughly 15 sequential round trips: user lookup, `assertTripEditable`, `assertProjectInMyOrg`, receipt check/move in GCS, trip currency lookup, the insert transaction (BEGIN/insert/insert/COMMIT), audit, then the `Expense` field resolvers for the returned fields. At ~100 ms each, that is most of the 3.5 s.

Fix, in order of effect:
1. **Netlify function region → Frankfurt (`fra`)**: *Cloud compute → Functions → Region → Configure*, then redeploy. Pro or Enterprise plan only. On a free plan, the alternative is the reverse: a Neon project in `aws-us-east-2` (Ohio), which means moving the data.
2. Deploy the round-trip fixes above (they cut round trips, which matter ~4× more at 100 ms each).
3. Pooled Neon host (`-pooler`) in the Netlify `DATABASE_URL`.

 2026-12-18 from measurements)

1. **Measure production, not dev.** Dev numbers cover the API and DB only. Production adds Netlify function cold starts (a new Prisma connection is ~210 ms, plus Neon compute wake-up after autosuspend) and has a bundled frontend. Run the same benchmark against the deployed site, cold (after >5 min idle) and warm.
2. **Neon pooled connection string in production.** The dev `DATABASE_URL` uses the direct endpoint (no `-pooler`). Serverless functions should use the pooler host to keep connection setup cheap. Check the Netlify env value.
3. **Clerk before data.** `/v1/environment` + `/v1/client` (~200 ms) must finish before `currentUser`, and `PrivateSet` waits for `currentUser` before any page query starts. Cheap step: `<link rel="preconnect">` to the Clerk Frontend API origin and the API origin in `web/src/index.html`.
4. Unbounded `expenses` query: 54 rows now, 62 ms. Add `take`/`orderBy` when the list grows; not a bottleneck today.
5. Sidebar queries (3 per page) run in parallel with the page query (50–250 ms) and don't block content. At mobile width they are started and aborted; low priority.
6. Dashboard `expensesByCategory` loads every row to sum in JS. With 59 expenses the whole dashboard is 96 ms; revisit with more data.
7. `reauthenticate()` on every `user` change: not seen on page load (one `currentUser` call per load). Low.
8. Low: lazy-load `pdfjs-dist` in `ReceiptPreview`; bundle size check on a production build.

## Next scan (deep mode)

Goal: replace guesses with numbers, then re-rank the list above.

1. **DevTools MCP** (WSL, snap Chromium: the MCP cannot launch it itself). Start Chromium with a debug port, attach the MCP to it, reconnect with `/mcp`:

       chromium-browser --remote-debugging-port=9222 --user-data-dir=$HOME/snap/chromium/common/devtools-profile --no-first-run &
       claude mcp add chrome-devtools -s local -- npx chrome-devtools-mcp@latest --browser-url=http://127.0.0.1:9222

2. **Sign in once** in that Chromium window (the profile dir keeps the Clerk session).
3. **Baseline** (same conditions each time, cold and warm): Lighthouse + a trace on `/home`, `/expenses`, `/trips`, `/expenses/new`. Record LCP, INP, CLS, TTFB and the slowest `graphql` requests.
4. **Attribute the time**: Network tab on `graphql` requests, split into Clerk token, API wait and download. If API wait dominates, add timing logs around `getCurrentUser` and each resolver; check whether it is Neon cold start.
5. **Fix one item at a time**, re-measure, keep only what beats run-to-run noise (the skill's ledger rule). Log reverted attempts here.
6. **Guard**: a bundle-size budget and a Lighthouse CI run on `/home` once there is a baseline.

### Attempt ledger

| Idea | Baseline → Result | Verdict | Why |
|---|---|---|---|
| getCurrentUser cache | currentUser 72 → 7 ms; myMemberships 119 → 51 ms | keep | every request skips the user lookup |
| Dashboard `Promise.all` (with cache) | dashboard 316 → 96 ms | keep | ranges don't overlap (299–486 vs 76–280) |
| Reuse included relations in `Expense` resolvers | FindExpenses 127 → 62 ms | keep | ranges don't overlap |

Method (2026-12-18, local dev API → Neon dev branch, eu-central-1): in the signed-in page, each GraphQL query sent 10 times back to back with a fresh Clerk token; median reported. Neon round trip from the dev machine: ~23 ms per query, ~210 ms to open a connection, so query time is mostly the number of round trips. Scripts: `bench.js`/`init.js`/`collect.js` (not committed; see the session notes).

### Baseline page timeline (dev server, desktop 1440×900, fixes off)

| Page | Clerk ready | currentUser | Page query | Data done |
|---|---|---|---|---|
| `/home` | ~690 ms | 230 ms | DashboardQuery 485 ms | 1527 ms |
| `/expenses` | ~660 ms | 230 ms | FindExpenses 399 ms | 1388 ms |
| `/trips` | ~630 ms | 88 ms | TripsByUser 263 ms | 1140 ms |
| `/add-expense` (empty route, sidebar only) | ~655 ms | 82 ms | (sidebar only) | 937 ms |

The first ~470 ms is the Vite dev server serving 166 unbundled modules: not representative, measure a production build for that part. Clerk's `/v1/environment` + `/v1/client` take ~200 ms before `currentUser` can start. Sidebar queries run in parallel with the page query and do not block it.

Mobile width: the three sidebar queries start and are aborted ~25 ms later (shadcn sidebar mounts as desktop, then `useIsMobile` swaps it for the closed sheet). Wasted requests, nothing blocked.
