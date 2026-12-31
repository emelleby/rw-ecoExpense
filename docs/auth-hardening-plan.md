# Auth hardening plan

Step-by-step plan for making authentication and authorization in EcoExpense safe.
It is written so a developer who is new to the codebase can implement it in order, **test first**.

- Background findings: `docs/auth-issues.md` (first scan) and section 2 below (second review).
- Database rules you must follow while doing this: `docs/database-workflow.md`.
- Testing method: `.claude/skills/tdd/` (read `SKILL.md`, `tests.md`, `mocking.md` before you start).
- One PR per phase, from a feature branch into `development`. **Read "Start here" first.**

## Start here (state on 2026-12-09, after Phase 4)

**All of Phase 2 (PRs #67, #68, #70) and Phase M (M1 + MR #71, M2 #72, M3 #73) are merged into `development`**, with
the organization page and the sidebar user menu. Browser-checked by the owner (M3 not re-clicked). Neon `dev` has all
migrations through `20261210120000_membership_contract`.

**On `master` (released 2026-12-09, PRs #74 → #75): Phase 2, M1, MR, M2 and the organization page. Not M3**: #73
was merged into `development` 35 seconds after #74 (`development` → `test`) was merged. So `main` has the expand
migration but still has `User.organizationId`, `role`, `status`. M3 now reaches `main` in a later release, on its
own, and its guard *can* trip: before that release, run on `main` (read-only)
`select u.id from "User" u where u."organizationId" is not null and not exists (select 1 from "Membership" m where m."userId" = u.id and m."organizationId" = u."organizationId");`
It must return no rows; otherwise see "M3 state".

**3.1 is open as PR #77** (`auth-phase-3-1`, not merged). 3.2 is in the same PR. **3.4 is on branch
`auth-phase-3-4`** (branched from `auth-phase-3-1`; no PR yet). **Phase 4 is on branch `auth-phase-4`** (branched
from `auth-phase-3-4`; no PR yet). Still open: the manual checks in "Phase 3 done when", running the tests against
Neon `test`, and the Clerk metadata removal (Phase 4, not before 2026-12-16).

**Phase 4 state**

- Deleted `roles.sdl.ts`, `suppliers.sdl.ts`, `services/suppliers/`, `Organization.suppliers`, `Expense.supplier`,
  `supplierId` (SDL, inputs, and the two web queries that asked for it). Emptied `services/.keep` and `graphql/.keep`.
- `services/flights/flight.ts` and `flights.ts` were both in use: `flights.ts` is the `submitFutureFlights`
  resolver and called `flight.ts`, the Google Travel Impact Model client. Because Redwood treats every export under
  `services/` as a resolver, the client moved to `api/src/lib/travelImpactModel.ts` (`computeFlightEmissions`).
- The `console.log` of `currentUser` in `projects.ts` was already gone. Other `console.log`s in `expenses.ts` and
  `dashboard.ts` log numbers only; left as they are.
- `graphql.ts`: `loggerConfig.options.data` is `false`.
- `CLAUDE.md` "Accessing authentication" rewritten; ADR `docs/adr/0001-membership-in-database.md` records D1/D10.
- API tests 325/325 (local PostgreSQL). Web tests 94/95: `TestPage.test.tsx` fails the same way on `master`
  (`roles.join is not a function`), not caused by this work. `yarn cedar type-check`: 170 (was 192).

**3.4 state**

- API (`users.sdl.ts`, `users.ts`): `approveJoinRequest`, `rejectJoinRequest`, `setMemberRole`, `deactivateMember`,
  `reactivateMember` (all `@requireAuth(roles: ["admin", "superuser"])`, optional `organizationId` that only a
  superuser may point elsewhere), `updateMyProfile` (whitelists the 8 profile fields). `updateUser`,
  `UpdateUserInput` and `updateUserStatus` are gone; `deleteUser` is superuser only. `User.role` added (role in the
  shown organization, like `status`). Each mutation checks the membership's current status (approve/reject only
  `PENDING`, role/deactivate only `ACTIVE`, reactivate only `INACTIVE`), so approve cannot be used to change a role
  and reactivate cannot skip approval. "At least one active admin" is checked after the write inside a
  `Serializable` transaction. Audit actions: `membership.approve|reject|setRole|deactivate|reactivate`,
  `targetType: 'User'`, `details.organizationId` = the organization acted in.
- Tests 325/325. The 12 plan slices plus guards (member/other-org refusals, reactivate ≠ approve, approve ≠ role
  change, `User.role`), written as one batch and seen red before the code. Seam C: new rows, no `isSuperuser` in any
  input or mutation argument, `UpdateMyProfileInput` fields pinned. The seam C rows passed on first run (SDL was
  written first, for the web work).
- Web (not browser-checked): `/users` has Pending (Approve / Approve as admin / Deny), Active (Make admin/member,
  Deactivate; hidden on your own row) and Deactivated (Reactivate). `/users/{id}` shows role/status; Delete only for
  superusers. `/users/{id}/edit` is now a role editor. `Address.tsx` uses `updateMyProfile`. Mutations live in
  `web/src/hooks/useMembershipActions.ts`.
- Tests were run against a local PostgreSQL (`TEST_DATABASE_URL=postgresql://…localhost/ecotest`) because the cloud
  session could not reach Neon on port 5432. Run them once against Neon `test` before merging.
- `yarn cedar type-check`: 192 (was 185 after M1); the new ones are the usual Redwood resolver-type / `mockCurrentUser`
  errors in `users.ts` and `users.test.ts`.

**3.1 state**

- API: `submitTripForReimbursement`, `withdrawReimbursementRequest`, `approveReimbursement`, `rejectReimbursement`,
  `confirmReimbursementReceived`, `tripsForReview` (admin). One `TRANSITIONS` table and one `move()` in `trips.ts`.
  `updateReimbursementStatus` is deleted. Tests 303/303 (16 new slices, written as one batch, seen red before the code).
- Web: the three old callers use submit/withdraw; "can edit" is `NOT_REQUESTED`/`REJECTED`; rejection reason and
  "Resubmit" on the trip page; admin page `/reimbursements` (sidebar Tools → Reimbursements) with Approve / Reject.
- Not done: reject reason uses `window.prompt` (plan says dialog); the page opens the trip report, not a read-only
  trip page; non-owner edit/delete controls are not hidden yet (that is 3.2); the manual browser check in "Phase 3
  done when" has not been run.

**M3 state**

- Migration `20261210120000_membership_contract` drops `User.organizationId`, `User.role`, `User.status` (and the
  FK). It first refuses (raises) if any user's `organizationId` has no matching `Membership` row. Checked on `dev`
  (2026-12-10): 0 such rows. A member an admin removed after M1 would trip it (stale `organizationId`); then set that
  user's `organizationId` to null and re-run. No drift against the schema.
- No service or resolver change was needed; only the `users` and `trips` standard scenarios (dropped their unused
  `Organization` create) and `scripts/backfillRolesFromClerk.*` (deleted: it wrote `User.role`). Tests 290/290.
- Neon `dev` is contracted: any branch made before M3 fails on `User` queries (its Prisma client selects the dropped
  columns). Rebase old branches on `development`; run `yarn cedar prisma generate` after switching.
- M3 reaches `master` in the same release as M1: `main` runs expand, organization status and contract in one deploy.
  The guard cannot trip (nothing runs between the copy and the drop), but there is no point to roll back to pre-M1
  code afterwards: only a Neon restore.

**Releasing Phase 2 to `master`** (owner; the merge was done 2026-12-09 without M3, see above. Steps 2 and 4 not confirmed)

1. **Done (owner, 2026-12-09):** run the backfill one last time on `main` and `dev`, then the check query from "Phase 2 done when → 2A".
   **Do this before M1's migration reaches that database** (a deploy preview of M1 migrates `dev`): the migration
   copies `User.role`/`status` into `Membership` once; a backfill after it writes columns nothing reads.
2. Before merging, record on `main` (read-only): `select count(*) from "User" where "organizationId" is not null;`
   M3 drops that column, so it cannot be counted afterwards. Optionally take a Neon restore point of `main`.
3. Merge `development` → `test` → `master`. (The backfill script is deleted in M3.)
4. After the deploy: `select count(*) from "Membership"` on `main` must equal the number from step 2. Sign in to
   production and check the organization switcher and admin menu.

**M1 state**

- Migration `20261209120000_membership_expand` (hand-written; checked on Neon `test`: row copy, no schema drift).
  Applied to `dev` by the `development` deploy previews; not yet on `main` (reaches it with the merge to `master`).
  After migrating each: `select (select count(*) from "Membership"), (select count(*) from "User" where "organizationId" is not null)` must match.
- All 11 slices are in. Slices 1–5 and "deactivating … other memberships" were seen red first; slices 6–9 and 11
  passed on first run because the refactor commit (moving every read to `Membership`) already did the work.
- Beyond the slice list: an admin's `deleteUser` removes only the membership in their active organization (the
  user may belong to others); superuser `manageUser` edits the membership in the given organization (else moves
  the oldest one); `purgeOrganization` deletes only users with no other membership; `User.organizationId`,
  `status`, `organization` (GraphQL) describe the membership in the caller's active organization and are nullable.
- "The organization they created" (fallback rule 4) is approximated by the oldest `ADMIN` membership: there is no
  `Organization.createdById`.
- A user with no active membership and no waiting request now gets `status: null` (rule 5), also when deactivated.
- Web: only `OnboardingPage` changed (to `myMemberships`, `cancelJoinRequest(organizationId)`). The rest is M2.
- `yarn cedar type-check`: 185 errors (was 167). The new ones are the same Redwood resolver-type errors as elsewhere.

**Organization page (after M2)**

- Admin menu → Organization (`/organization`): edit the active organization, or "delete" it. Deleting only sets
  `Organization.status = INACTIVE` (+ `deactivatedAt`, audit `organization.deactivate`); a superuser purges it later
  from Manage users → Organizations, where it shows as inactive (or reactivates it).
- A membership in an `INACTIVE` organization counts as `INACTIVE` everywhere (`statusOf` in `memberships.ts`): sign-in,
  switching, `myMemberships`, waiting requests. Load `Organization: { select: { status: true } }` with memberships.
- Inactive organizations are hidden from `organizations` (except for superusers) and refuse join requests.
- Migration `20261209150000_organization_status` (hand-written, no drift against the schema).

**MR notes**

- A user-owned rate with no organization or customer now belongs to no organization (no API creates one).
- `updateUserStatus(id, organizationId)`: superusers may name any organization. The web does not pass it; the Users
  page only shows the active organization.
- `User` rows from `usersByOrganization` / `updateUserStatus` describe the membership in that organization.
- Private fields and `updateUser` need an `ACTIVE` membership, so a deactivated member's bank details are hidden too.
- Membership rules shared by sign-in, approval, switching and `signInAs` are in `api/src/lib/memberships.ts`.

**2D notes**

- `sharedTripReport` returns the closed `SharedTripReport` type, built by hand from one `select`.
  `SharedTripReportCell` maps it back onto the shape `TripReport` takes.
- `isOrgAdmin` is in `authz.ts`. `User` guards `bankAccount`, `iban`, `swiftBic`, `internationalAccountName`,
  `internationalBankAddress`, `homeAddress`, `homeLatitude`, `homeLongitude` (the user, or an admin of the user's
  organization). Superusers do not see them (D7).
- List relations returning user-owned rows filter with `readableByMe`: `User.trips`, `User.expenses`,
  `Project.trips`, `Project.expenses`, `Trip.expenses`, `Supplier.expenses`, `Rate.workEntries`.
  `Organization.users` keeps its 2C guard. `Sector.expenses` and `ExpenseCategory.expenses` are deleted.
- Single-row relations (`Expense.trip/user/receipt`, `Receipt.expense`, `Trip.user`, `WorkEntry.user`,
  `Project.createdBy`) were reviewed and left as they are: they return the parent of a row the caller could already
  read, or a `User`, whose private fields are guarded.
- Fixture expenses now have a `projectId` (as the app sets it), so `Project.expenses` has something to filter.
- The GraphQL `ReimbursementStatus` enum still lacks `REJECTED` and `RECEIVED` (added in 3.1). This adds one
  type-check error in `sharedTripReport`.
- All API tests share the one Neon `test` database, wiped on every run: never run two test runs (or two agents
  that run tests) at the same time. `--testPathPattern` goes through a shell: do not put `|` in it.
- `.humanlayer/` is local and untracked; do not commit it.

| Part | State |
|---|---|
| Step T (test harness) | Done |
| Phase 0 (emergency fixes) | **Live in production** (PRs #59, #60) |
| Phase 1 (membership in the database) | **Live in production** (PRs #61–#63). Backfill run on `dev`, and on `main` by the owner. |
| Phase 2 (database is trusted, every service checks access) | **Live in production** (PRs #67, #68, #70; released with #75) |
| Phase M (several organizations per user, section 7b) | **M1, MR, M2 live in production** (#75). M3 (#73) only in `development` |
| Phase 3.1 (reimbursement review) | **PR #77 open** (API 303/303; web not browser-checked) |
| Phase 3.2 (admin read-only view) | In PR #77 (web only) |
| Phase 3.4 (user and membership management) | **Branch `auth-phase-3-4`** (API 325/325; web not browser-checked) |
| Phase 3.3 | Moved to 2.1b |
| Phase 4 (cleanup) | **Branch `auth-phase-4`**, all items done except the Clerk metadata removal (not before 2026-12-16) |

**What the app does today**

- On `master`, roles still come from Clerk `publicMetadata`. With 2A, `getCurrentUser` (`api/src/lib/auth.ts`) reads
  `User.role` and `User.isSuperuser` instead, only for users whose `User.status` is `ACTIVE`, and returns the typed
  `CurrentUser` from 2.1.
- The database has `User.role`, `User.isSuperuser`, `User.status` (`PENDING` / `ACTIVE` / `INACTIVE`), trip review
  fields and `AuditLog`.
- Onboarding writes the role to both Clerk and the database. With 2B, onboarding goes through
  `api/src/services/onboarding/` (`onboardCreateOrganization`, `requestToJoinOrganization`, `cancelJoinRequest`,
  `myMembership`, all `@requireSignedIn`), writes only the database, and takes name and email from Clerk.
  `updateUserRole` and `createUser` are gone. `@requireAuth` means an active membership.
- With 2C, every service applies the access matrix through `api/src/lib/authz.ts`. `Organization.users` is
  visible only to that organization's admins and superusers.
- With 2D, relation resolvers no longer return other members' rows or private fields, and `sharedTripReport`
  returns a closed type.
- Known gaps after 2C: `suppliers` (removed in Phase 4); `users()` has no check inside the service, only the
  SDL role; creating a work entry through GraphQL probably fails (input has no `description`, the column is
  required), which was already broken before 2C; `updateReimbursementStatus` checks the owner's organization
  until 3.1. A work entry's organization comes from its rate (`IN_ORG.workEntry`), not its project or customer:
  the input only carries a rate.

**Facts about this project that change how to weigh risk**

- There are no real users yet, apart from the owner's own superuser account. The other accounts are test accounts.
- Production (`master`) runs on **Clerk's development instance**. Local, `dev` and production share the same Clerk
  users and `publicMetadata`, and the same `sk_test_` key.

**Open, not confirmed by anyone** (ask the owner; none of these blocks starting Phase 2)

- Netlify `DATABASE_URL` scoping. The value is secret and cannot be read back. Verify in a build log: search for
  `Datasource`. A deploy preview must name the same host as the local `.env` `DATABASE_URL`; production must not.
- Manual browser checks for Phase 0 and 1: onboarding (create / join / approve), profile and Users pages, adding a
  flight shows emissions.
- A Clerk account with no database row is still marked `superuser` in Clerk (the backfill lists it under
  `missingInDb`). It should be deleted there.

**Working in this repo**

- Tests: `yarn cedar test api --no-watch`. Last result: 325/325 (on `auth-phase-4`).
- `yarn cedar type-check` already reports 167 errors on `development` (169 on `auth-phase-2b`: the new onboarding
  service has the same Redwood relation-type errors as the other services). Compare against that; do not expect zero.
- The owner's local `yarn cedar dev` runs from the working folder. Checking out a branch with new migrations there
  breaks it until Neon `dev` is migrated. Say so before doing it.
- Every non-production Netlify build migrates the shared Neon `dev` database; a merge to `master` migrates `main`.
- Some files use CRLF line endings; keep them as they are.
- Flow: feature branch → PR to `development` → `test` → `master`. The owner merges.
- Running a script against production: set `DATABASE_URL` in the shell from
  `neon connection-string main --project-id steep-rice-47162131 --pooled` (it wins over `.env`), run, then `unset` it.

---

## 1. Decisions (already made, do not re-open)

| # | Decision |
|---|---|
| D1 | **The database is the source of truth** for a user's role, organization and status. Clerk is used **only for identity** (who is signed in). Nothing in Clerk `publicMetadata` or the session token is trusted for authorization after Phase 2. |
| D2 | A **member** sees and edits only their own trips, expenses, receipts and work entries. |
| D3 | An **admin** can **see** every member's trips/expenses/receipts in their own organization, can **approve or reject** a reimbursement request, but can **never edit or delete** another member's trip or expense. Admins edit their own data like any member. |
| D4 | If an admin **rejects** a reimbursement request, the trip becomes editable for its owner again. The owner fixes it and resubmits. |
| D5 | Joining an organization **requires admin approval**. A user whose request is not approved cannot do anything except see the onboarding page. |
| D6 | Any signed-in user can list organizations (id + name only) so they can request to join one. |
| D7 | **Superuser** is a platform-operator flag. It grants access to platform admin (organizations, sectors, expense categories, tasks, role management across orgs). It does **not** grant access to any organization's expenses or trips. A superuser who needs that must also be an admin of that organization (D3). |
| D8 | The API is **deny by default**. Only `sharedTripReport` is public. |
| D9 | The work is done **test first** (red → green) at the four agreed seams in section 4. |
| D10 | A user can belong to **several organizations** (member in one, admin in another). Memberships live in our own `Membership` table, **not in Clerk Organizations**. The API acts in one **active organization** at a time; the user switches it. Built in Phase M (section 7b). Until then a user has one organization. |

### Glossary

- **Trip** – a set of expenses. In the UI it is also called a *trip report*; it is what a user submits for reimbursement.
- **Reimbursement request** – a trip whose `reimbursementStatus` is `PENDING`.
- **Membership** – the user's `organizationId` + `role` + `status`. Until Phase M these are columns on `User`;
  from Phase M a row in `Membership`, one per organization.
- **Active organization** – the organization the current request acts in. `currentUser.organizationId`, `role` and
  `status` always describe the membership in this organization.
- **Active member** – `status = ACTIVE` and `role` is set.
- **Pending user** – has requested to join an organization; `status = PENDING`, `role = null`.

---

## 2. What was wrong before Phase 0 (summary)

From `docs/auth-issues.md` (F1–F8) plus a second review of the service bodies (N1–N9):

| Id | Problem | Severity |
|---|---|---|
| F1 | `updateUserRole` is `@skipAuth`: anyone on the internet can make anyone `superuser`. | Critical |
| N1 | `updateUser` has no ownership check: any user can change anyone's IBAN/bank account (payment fraud). | Critical |
| N6 | `expense(id)` is public and the graph is traversable: `expense(id:1){ user { iban } }`, `sharedTripReport(token){ user { organization { users { iban } } } }` leak personal and bank data. | Critical |
| N4 | `deleteReceipt(id, url)` deletes whatever GCS object `url` points at. | High |
| N2 | `createUser` trusts client-supplied `clerkId`, `organizationId`, `status`. | High |
| N3 | Joining an org grants `member` instantly; `INACTIVE` status is never checked by the API, so admin approval is cosmetic. | High |
| N5 | `updateReimbursementStatus` lets anyone set any trip to any status. | High |
| F2/F3 | Admin-only mutations (`updateUserStatus`, `deleteUser`, org/sector mutations, user lists) only check "signed in". | High |
| F4 | `createTrip`, `updateTrip`, `deleteTrip`, `createExpense`, `submitFutureFlights` are `@skipAuth`. | High |
| IDOR | ~40 resolvers in 12 services look records up by `id` with no owner/org check (e.g. `updateExpense`, `deleteExpense`, `updateTrip`, `project`, `customer`, `rate`, `workEntry`). `Project.trips`/`Project.expenses` return every member's data. | High |
| N7 | `getCurrentUser` spreads the whole decoded token into `context.currentUser` (and so to the browser). | Medium |
| N8 | `functions/flightEmissions.ts` is an unauthenticated proxy to a paid API; `functions/hello.ts` echoes env vars. | Medium |
| N9 | Dead code: `roles.sdl.ts` (no `Role` model), suppliers SDL/service (no `Supplier` model), `api/src/services/.keep` (contains a copy of `updateUserRole`). | Low |
| F8 | No authorization tests. | Medium |

---

## 3. Target access matrix

This table is the spec. Tests are written from it, one behaviour at a time.
"Own" = `record.userId === currentUser.dbUserId`. "Org" = record belongs to `currentUser.organizationId`.

| Resource / action | Anonymous | Signed in, no membership / pending | Member | Admin | Superuser flag only |
|---|---|---|---|---|---|
| List organizations (id, name) | ✗ | ✓ | ✓ | ✓ | ✓ |
| Create organization (becomes its admin) | ✗ | ✓ (only if no membership yet; from Phase M: ✓) | ✗ (from Phase M: ✓) | ✗ (from Phase M: ✓) | ✓ (platform admin) |
| Request to join an organization | ✗ | ✓ (only if no membership yet; from Phase M: any organization they are not in) | ✗ (from Phase M: ✓) | ✗ (from Phase M: ✓) | – |
| Update organization | ✗ | ✗ | ✗ | own active org (`updateMyOrganization`) | ✓ any |
| Deactivate organization (admin's "delete") | ✗ | ✗ | ✗ | own active org, typing its name (`deactivateMyOrganization`) | ✓ (reactivate via `updateOrganization`) |
| Delete organization for good (`purgeOrganization`) | ✗ | ✗ | ✗ | ✗ | ✓ |
| Trips / expenses / receipts / work entries: read | ✗ | ✗ | own | own + org | ✗ (unless admin of that org) |
| Trips / expenses / receipts / work entries: create, update, delete | ✗ | ✗ | own, only while trip is `NOT_REQUESTED` or `REJECTED` | own only (same rule) | ✗ |
| Submit / withdraw reimbursement request | ✗ | ✗ | own | own | ✗ |
| Approve / reject / mark paid | ✗ | ✗ | ✗ | org | ✗ |
| Confirm money received (`RECEIVED`) | ✗ | ✗ | own | own | ✗ |
| Create / revoke share link | ✗ | ✗ | own | own | ✗ |
| `sharedTripReport(token)` | ✓ (closed type, see 3.5) | ✓ | ✓ | ✓ | ✓ |
| Projects, customers, rates: read | ✗ | ✗ | org | org | ✗ |
| Projects: create | ✗ | ✗ | org | org | ✗ |
| Projects: update/delete | ✗ | ✗ | ✗ | org | ✗ |
| Customers, rates: create/update/delete | ✗ | ✗ | org (current behaviour, see §11) | org | ✗ |
| Own profile (address, bank details) | ✗ | ✗ | own | own | own |
| Another user's profile fields (name, email) | ✗ | ✗ | ✗ | org | ✓ |
| Another user's bank fields (IBAN etc.) | ✗ | ✗ | ✗ | org (needed to pay out) | ✗ |
| Approve join request, change role, deactivate | ✗ | ✗ | ✗ | org (cannot grant superuser) | ✓ any org |
| Sectors, expense categories: read | ✗ | ✗ | ✓ | ✓ | ✓ |
| Sectors, expense categories: write | ✗ | ✗ | ✗ | ✗ | ✓ |
| Tasks | ✗ | ✗ | ✗ | ✗ | ✓ |
| `submitFutureFlights`, `flightEmissions` function | ✗ | ✗ | ✓ | ✓ | ✓ |

### Reimbursement state machine

```
                 owner submits                admin approves/pays          owner confirms
NOT_REQUESTED ─────────────────▶ PENDING ─────────────────────▶ REIMBURSED ───────────────▶ RECEIVED
      ▲                          │   │
      └──── owner withdraws ─────┘   │ admin rejects (reason required)
                                     ▼
                                 REJECTED ──── owner edits, then submits ───▶ PENDING
```

- Editable by owner: `NOT_REQUESTED`, `REJECTED`. Locked: `PENDING`, `REIMBURSED`, `RECEIVED`.
- Any transition not drawn above is refused with `ForbiddenError`.
- Moving to `REIMBURSED` also clears `shareToken` (existing behaviour, keep it).

---

## 4. How to implement: test first

### 4.1 The seams (agreed, do not add tests elsewhere)

A seam is the public boundary a test goes through. Tests are written **only** at these four:

| Seam | What you call in the test | What you may mock |
|---|---|---|
| **A. Service resolvers** | The exported resolver, e.g. `await deleteReceipt({ id })`, `await User.iban({}, { root })` | `src/lib/storage` (Google Cloud Storage) and `@clerk/express` (Clerk). Nothing else. |
| **B. `getCurrentUser(decoded, …)`** | `getCurrentUser({ id: 'clerk_x', ...claims }, { token: '', type: 'clerk' }, {})` | Nothing |
| **C. Schema check** | Reads every `api/src/graphql/*.sdl.ts` and inspects the directives | Nothing |
| **D. Scripts** | The script's default export, e.g. `await backfillRolesFromClerk({ args: { dryRun: true } })` | `@clerk/express` |

**Not seams (no direct tests):** the helpers in `api/src/lib/authz.ts` (they are covered through seam A),
relation resolvers in isolation from an access rule, private functions, web components.

**Not under automated test:** the `flightEmissions` HTTP function and the web UI. Check these by
hand as described in each step. If you want automated tests there, agree a new seam first.

Why these seams: every rule in the access matrix is enforced inside a service resolver (A). Identity
enters the app in exactly one place (B). "Only one public field" is a rule about the whole schema that no
resolver test can see (C). The scripts change production data once and must be safe to re-run (D).

**Important:** Redwood service tests call the resolver function directly, so the SDL directive
(`@requireAuth(roles: [...])`) is **not** executed in seam A tests. That is why role requirements written
in SDL are checked by seam C, and why services check permissions themselves (Phase 2).

### 4.2 Rules of the loop

1. **Red:** write **one** test for **one** behaviour from the step you are on. Run it. It must fail, and
   fail for the right reason (an assertion, not a typo or import error).
2. **Green:** write the smallest code change that makes it pass. Do not add checks that no test asks for yet.
3. Run the whole file again; everything must be green. Commit (`test+fix: <behaviour>`).
4. Pick the next behaviour. Repeat.
5. No refactoring inside the loop. Tidy-ups happen in code review after the step is done.

Test names are behaviours from the access matrix, written in domain words:
`'a member cannot delete another member's receipt'`, not `'deleteReceipt throws'`.

Expected values come from the spec (the matrix, the state machine) or fixed literals from the scenario,
never recomputed the way the code does it.

Verify results **through the interface**. To check a delete was refused, call the read resolver as the
owner and see the record is still there; do not query `db` directly. Exception: seam D (scripts), whose
only output is database state, and the `AuditLog` (no read interface exists).

### 4.3 Running tests

Scenario tests need a disposable database (add `--no-watch` outside an interactive terminal). `TEST_DATABASE_URL` in the root `.env` must point at the Neon
**`test`** branch (`docs/database-workflow.md`). It is wiped on every run.

```bash
yarn cedar test api --testPathPattern=receipts
```

```bash
yarn cedar test api --testPathPattern=receipts -t "cannot delete another member"
```

Use `--watch` while looping on one file.

### 4.4 Test fixtures (built in Step T)

- `api/src/lib/authz.scenarios.ts`: organizations A and B; users `adminA`, `memberA1`, `memberA2`, `pendingA`
  (`PENDING`, no role), `adminB`, `memberB`, `superuser` (member of B with `isSuperuser`). `memberA1` has a
  `NOT_REQUESTED` trip with an expense and a receipt, and a `PENDING` trip with an expense. `memberB` has one trip.
  `inactiveA` is deactivated; `multi` is member of A and admin of B, working in A.
- `api/src/lib/authz.testHelpers.ts`: `signInAs(user, organizationId?)` signs in a scenario user the way
  `getCurrentUser` would (from the scenario data, not re-read from the database); `seenAs(clerkId)` is
  `getCurrentUser` against the database as it is now.
- Redwood only loads the `.scenarios` file named after the test file, so each test file re-exports `authz` from
  its own scenarios file (`export { authz } from '../../lib/authz.scenarios'`).
- New access tests go in the existing test file, in a `describe('access', …)` block. When an old test breaks
  because a guard now refuses it, sign in as the right user; never loosen the guard.

---

## 5. Phase 0 – Emergency fixes (done)

The step-by-step text is in git history; the tests are the record of the behaviour. What later phases rely on:

- Only `sharedTripReport` is public. `api/src/graphql/authCoverage.test.ts` (seam C) lists public fields and the
  fields that require a role. Add a row there for every new role-restricted field.
- `updateUserRole` sets up only your own account, once. `createUser` uses the caller's `clerkId`.
- `Query.user` allows yourself, an admin of the same organization, or a superuser.
- `createTrip` / `updateTrip` ignore `reimbursementStatus`, `approvedDate`, `transactionId` and (on update) `userId`.
  `updateReimbursementStatus` allows only the steps of the state machine that existed then.
- `trips.ts` exports `assertTripOwner`.
- `flightEmissions` requires an active role, uses `clerkAuthDecoder` and sends no CORS headers.
- **Still open, fix in 2.4:** receipt URLs sent to `createExpense` / `updateExpense` are stored as given. A user who
  knows another receipt's URL can attach it to their own expense, then delete it, which removes the file.
- Known until Phase 3: the edit-user form silently ignores status and bank fields.

---

## 6. Phase 1 – Membership in the database (done)

- Migrations `20261207120000_auth_membership_enums` and `20261207120100_auth_membership_defaults`. The second one
  turned existing `INACTIVE` users (then meaning "waiting") into `PENDING`.
- `REJECTED` exists in the database enum but **not** in the GraphQL enum yet; add it in 3.1.
- `scripts/backfillRolesFromClerk.ts` (`--dryRun` supported) copies Clerk roles to the database. It never clears a
  role or superuser flag, and reports `updated`, `unchanged`, `mismatched`, `missingInDb`.
- `scripts/makeSuperuser.ts --email …` is the only way to create a superuser.
- `api/jest.config.js` also searches `scripts/` (seam D).
- Onboarding (`updateUserRole`) writes `role`, and `status: 'ACTIVE'` for the creator of an organization.

---

## 7. Phase 2 – Trusted context and authorization in every service (next)

Phase 2 ships as **four PRs**, in this order. Each one can be deployed by itself.

| PR | Steps | Depends on | Notes |
|---|---|---|---|
| **2A** Roles from the database | 2.1 | – | The point where Clerk stops being trusted. The last backfill happens right before 2A reaches `master` (see "done when"). |
| **2B** Onboarding and directives | 2.1b, 2.2 | 2A | API and web change together; manual browser check. |
| **2C** Every service checks access | 2.3, 2.4 | 2A | Largest PR. May be split into 2C-1 (trips, expenses, receipts) and 2C-2 (the rest). Does not need 2B: `me()` checks the status itself. |
| **2D** Shared report and the graph | 2.4b, then 2.5 | 2C (uses `isOrgAdmin`, `readableByMe`) | 2.4b must come first: 2.5 would otherwise break the public shared link. |

2B and 2C can be worked on at the same time once 2A is merged.

Why 2A can ship alone: after 2.1, today's onboarding still works. `updateUserRole` writes the database role (and
`ACTIVE` for the creator of an organization). Join requests already store `role: MEMBER`, and approval sets `ACTIVE`.
Only 2.2 (`@requireAuth` = active member) closes the old onboarding mutations, so 2.1b and 2.2 ship together.

Two things must hold when each PR is deployed, because Phase 2 ships without Phase 3:

1. **Onboarding must work.** It calls `createOrganization`, `createUser` and `updateUserRole` before the user is
   active, and 2.2 and 2.4 close those. So onboarding is rebuilt in 2B (2.1b).
2. **Submitting a trip must work.** `Trips.tsx`, `ExpenseTable.tsx` and `ExpenseDetails.tsx` use
   `updateReimbursementStatus`. Keep it unchanged until 3.1 replaces it.

No schema changes are expected in this phase.

### 2.1 `getCurrentUser` reads membership from the database — seam B

First update `signInAs` in `authz.testHelpers.ts` to the new shape (code below). Then, in `auth.test.ts`:

1. `'roles come from the database, not Clerk'` — `memberA1` with token `metadata.roles: ['admin']` → `roles: ['member']`.
2. `'an admin gets the admin role'`.
3. `'a superuser gets the superuser role as well as their organization role'` → `['member', 'superuser']`.
4. `'a deactivated user has no roles'` — set a user to `INACTIVE` in the scenario.
5. `'the current user has exactly the documented fields'` — keys are `id, dbUserId, organizationId, role, isSuperuser, status, roles`.

Keep the Phase 0 seam B tests; update their expected shape where the type changed.

Expect old tests to break: some call `mockCurrentUser` without a `status`, and some scenario files create users
without one (the default is now `PENDING`). Give them an active user. Existing `signInAs(u, roles)` calls lose the
second argument.

`organizationId`, `role` and `status` describe **the active organization's membership** (D10). Today that is the
only membership. Phase M changes only where `getCurrentUser` reads them from; services and tests that use `me()` do
not change. Keep it that way: no service reads `User.organizationId` / `User.role` / `User.status` directly.

A user who is superuser but has no organization role cannot use the app's pages (`Routes.tsx` requires `admin` or
`member`). Today no such user exists; do not create one with `makeSuperuser`.

Target code:

```ts
export type CurrentUser = {
  id: string                // Clerk user id (kept as `id` for compatibility)
  dbUserId: number | null
  organizationId: number | null
  role: 'MEMBER' | 'ADMIN' | null
  isSuperuser: boolean
  status: 'PENDING' | 'ACTIVE' | 'INACTIVE' | null
  roles: string[]           // derived, used by @requireAuth(roles) and the web hasRole()
}

export const getCurrentUser = async (decoded): Promise<CurrentUser | null> => {
  if (!decoded?.id) return null

  const user = await db.user.findUnique({
    where: { clerkId: decoded.id },
    select: { id: true, organizationId: true, role: true, isSuperuser: true, status: true },
  })

  const active = user?.status === 'ACTIVE'
  const roles: string[] = []
  if (active && user.role) roles.push(user.role.toLowerCase()) // 'admin' | 'member'
  if (active && user.isSuperuser) roles.push('superuser')

  return {
    id: decoded.id,
    dbUserId: user?.id ?? null,
    organizationId: user?.organizationId ?? null,
    role: user?.role ?? null,
    isSuperuser: !!user?.isSuperuser,
    status: user?.status ?? null,
    roles,
  }
}
```

```ts
// authz.testHelpers.ts, Phase 2 shape
export const signInAs = (u) =>
  mockCurrentUser({
    id: u.clerkId,
    dbUserId: u.id,
    organizationId: u.organizationId,
    role: u.role,
    isSuperuser: u.isSuperuser,
    status: u.status,
    roles: u.status === 'ACTIVE'
      ? [u.role?.toLowerCase(), u.isSuperuser && 'superuser'].filter(Boolean)
      : [],
  })
```

The role strings stay `admin` / `member` / `superuser`, so `web/src/Routes.tsx` and `hasRole()` keep working.

### 2.1b Onboarding — seam A, then seam C

Add `api/src/directives/requireSignedIn/requireSignedIn.ts` first (see 2.2); these fields need it.

New SDL (`api/src/graphql/onboarding.sdl.ts`):

```graphql
type Membership {
  status: USER_STATUS
  role: String
  organization: Organization
}

type Query {
  myMembership: Membership @requireSignedIn
}

type Mutation {
  onboardCreateOrganization(input: CreateOrganizationInput!): Organization! @requireSignedIn
  requestToJoinOrganization(organizationId: Int!): Membership! @requireSignedIn
  cancelJoinRequest: Boolean! @requireSignedIn
}
```

Mock `@clerk/express` so `clerkClient.users.getUser` returns a fixed name and email. Sign in a brand-new
Clerk id with no `User` row (`mockCurrentUser({ id: 'clerk_new', dbUserId: null, status: null, roles: [] })`).

Slices:

1. `'a new user can create an organization and becomes its active admin'` — then `getCurrentUser` (seam B) for `clerk_new` returns `roles: ['admin']`.
2. `'the new user's name and email come from Clerk, not the browser'` — `myMembership` / `user` shows Clerk's email.
3. `'a new user can ask to join an organization'` — `myMembership` → `status: 'PENDING'`, `role: null`.
4. `'a user waiting to join has no roles'` — seam B → `roles: []`.
5. `'an active member cannot ask to join another organization'` (**temporary, until Phase M**).
6. `'an active member cannot create another organization'` (**temporary, until Phase M**).
7. `'a deactivated user cannot ask to join again'`.
8. `'a user waiting to join can cancel and then join another organization'`.
9. `'if creating the organization fails, no user is created'` — duplicate `regnr` → error, and `myMembership` is still `null`.
10. `'approving a join request makes the user an active member'` — `requestToJoinOrganization`, then
    `updateUserStatus` as `adminA`, then seam B → `roles: ['member']`. The join request stores `role: null`, so
    `updateUserStatus` must set `MEMBER` when the user has no role (and keep an existing one). Without this,
    approved users get no roles at all.

Decisions for this step (confirmed by the owner on 2026-12-08):

- `cancelJoinRequest` **deletes** the `PENDING` user row (the same as `rejectJoinRequest` in 3.4). Afterwards
  `myMembership` is `null`. It refuses anyone who is not `PENDING`.
- A `PENDING` user **cannot** call `onboardCreateOrganization`. They cancel first (slice 8 shows the path). Add the
  slice `'a user waiting to join cannot create an organization'` (**temporary, until Phase M**).

Slices 5, 6 and the one above exist only because `User` can hold one organization. Name them with
`(until Phase M)` in the test name so Phase M can find and delete them.

Remove in this step, with their tests (deleting tests of removed mutations is expected):

- `updateUserRole` and `createUser`: SDL, service, `CreateUserInput`.
- The `/users/new` route, page and `NewUser` component (the form already fails).
- `createOrganization` becomes `@requireAuth(roles: ["superuser"])`; add it to the seam C table.

Web changes (manual check):

- `NewOrganization.tsx` is used **both** by onboarding and by the superuser page `/admin/organizations/new`.
  Onboarding calls `onboardCreateOrganization`; the admin page calls only `createOrganization` (today it also
  tries to create a user for the superuser).
- `OnboardingCell.tsx`: one call to `requestToJoinOrganization`.
- After either, `await reauthenticate()` from `useAuth()`. Remove `user.reload()`.
- `OnboardingPage.tsx`: remove the `<pre>` blocks that print `userMetadata`. Use `myMembership` to show
  "waiting for approval" with "Cancel request" when `PENDING`.

### 2.2 Directives — seam C and seam A

- **Seam C slice:** `'only onboarding fields allow signed-in users without membership'` — every field with
  `@requireSignedIn` is in `['Query.organizations', 'Query.myMembership', 'Mutation.onboardCreateOrganization', 'Mutation.requestToJoinOrganization', 'Mutation.cancelJoinRequest']`.
  Green: `api/src/directives/requireSignedIn/requireSignedIn.ts` (copy `requireAuth.ts`; the validator only
  checks `isAuthenticated()`), on the 2.1b fields and on `organizations`. 2.1b already added most of these, so
  only `organizations` is left to move.
- `@requireAuth` (no roles) now means **active member**: `requireAuth()` in `api/src/lib/auth.ts` throws
  `ForbiddenError('Your membership is not active')` when `context.currentUser.status !== 'ACTIVE'`. This is
  enforced by the directive, which seam A cannot see, so services also call `me()` (2.3). The seam A slices
  in 2.4 (`'a pending user …'`) prove it.

### 2.3 Authorization helpers (`api/src/lib/authz.ts`) — no direct tests

These helpers exist so every service applies the same rules. They are **not** a seam: they get covered
by the seam A tests in 2.4. Write each helper only when a 2.4 slice needs it.

```ts
import { ForbiddenError } from '@cedarjs/graphql-server'
import { db } from 'src/lib/db'

const NOT_FOUND = 'Not found' // same message for "missing" and "not yours": do not leak which ids exist

export const me = () => {
  const u = context.currentUser
  if (!u?.dbUserId || u.status !== 'ACTIVE') throw new ForbiddenError('Your membership is not active')
  return u
}

export const isOrgAdmin = (organizationId: number) => {
  const u = me()
  return u.role === 'ADMIN' && u.organizationId === organizationId
}

/**
 * Where a user-owned record gets its organization from: the RECORD's organization (via its project or customer),
 * never the owner's. A user can be in several organizations (D10), so the owner's organization says nothing about
 * which organization a trip belongs to.
 */
const IN_ORG = {
  trip: (o: number) => ({ Project: { organizationId: o } }),
  expense: (o: number) => ({ Trip: { Project: { organizationId: o } } }),
  workEntry: (o: number) => ({
    OR: [{ project: { organizationId: o } }, { customer: { organizationId: o } }],
  }),
}

/** Prisma `where` for records a user may READ in the active organization: own, or all if admin. */
export const readableByMe = (model: keyof typeof IN_ORG) => {
  const u = me()
  const inOrg = IN_ORG[model](u.organizationId)
  return u.role === 'ADMIN' ? inOrg : { AND: [inOrg, { userId: u.dbUserId }] }
}

/** Prisma `where` for records a user may WRITE in the active organization: always only their own. */
export const writableByMe = (model: keyof typeof IN_ORG) => ({
  AND: [IN_ORG[model](me().organizationId), { userId: me().dbUserId }],
})

export const assertTripReadable = async (tripId: number) => {
  const trip = await db.trip.findFirst({ where: { id: tripId, ...readableByMe('trip') } })
  if (!trip) throw new ForbiddenError(NOT_FOUND)
  return trip
}

export const assertTripEditable = async (tripId: number) => {
  const trip = await db.trip.findFirst({ where: { id: tripId, ...writableByMe('trip') } })
  if (!trip) throw new ForbiddenError(NOT_FOUND)
  if (!['NOT_REQUESTED', 'REJECTED'].includes(trip.reimbursementStatus)) {
    throw new ForbiddenError(`Cannot modify a trip that is ${trip.reimbursementStatus.toLowerCase()}`)
  }
  return trip
}

export const assertExpenseReadable = async (id: number) => { /* same pattern on db.expense */ }
export const assertExpenseEditable = async (id: number) => {
  /* findFirst({ where: { id, ...writableByMe('expense') } }) then assertTripEditable(expense.tripId) */
}

export const assertSameOrgUser = async (userId: number) => {
  const target = await db.user.findUnique({ where: { id: userId } })
  const u = me()
  if (!target || (!u.isSuperuser && target.organizationId !== u.organizationId)) {
    throw new ForbiddenError(NOT_FOUND)
  }
  return target
}

export const audit = (action: string, targetType: string, targetId: string | number, details?: object) =>
  db.auditLog.create({
    data: {
      actorUserId: context.currentUser?.dbUserId ?? null,
      organizationId: context.currentUser?.organizationId ?? null,
      action, targetType, targetId: String(targetId), details,
    },
  })
```

`IN_ORG` uses the relation names as they appear in `schema.prisma` today (`Trip.Project`, `Expense.Trip`,
`WorkEntry.project` / `WorkEntry.customer`). Check the model before using it and adapt. In the 2.4 table,
`readableByMe()` / `writableByMe()` mean the call with the matching model name; receipts use
`{ Expense: readableByMe('expense') }`.

### 2.4 Every service applies the access matrix — seam A

Go service by service, in the order of the table (most sensitive first). For each service, write slices
in this order, skipping any that do not apply:

1. **Other organization:** a user from org B cannot read / change org A's record.
2. **Other member:** `memberA2` cannot read / change `memberA1`'s record.
3. **Pending user:** `pendingA` is refused (`'Your membership is not active'`).
4. **Admin reads, never writes:** `adminA` can read `memberA1`'s record, but update/delete is refused.
5. **Locked trip:** the owner cannot change anything on a `PENDING`, `REIMBURSED` or `RECEIVED` trip, and can on `REJECTED`.
6. **Input cannot pick the owner:** `userId` / `organizationId` in `input` are ignored.
7. **The owner can still do it:** one protecting test for the normal case, if none exists yet.

Also write, once, in `trips`: `'an admin sees trips by the trip's organization, not the owner's'`. In the scenario,
give `memberA1` a trip on a project of org B. `adminA` must not see it, and `adminB` must. (The schema already
allows this today.)

Phase 0 tests already cover some of these; do not duplicate them, just keep them green.

| Service | Resolver(s) | Rule (green) | Slices that must exist |
|---|---|---|---|
| `trips` | `trips`, `tripsByUser`, `topTripsByUser` | `writableByMe()` | 2, 3 |
| | `trip(id)` | `assertTripReadable` | 1, 2, 3, 4 (read) |
| | `createTrip` | `userId` from `me()`; `projectId` must be in `me().organizationId` | 3, 6, plus `'a member cannot create a trip on another organization's project'` |
| | `updateTrip`, `deleteTrip` | `assertTripEditable` | 1, 2, 4 (write refused), 5 |
| | `createShareLink`, `revokeShareLink` | owner only | 4 (`'an admin cannot share a member's trip'`) |
| | `updateReimbursementStatus` | **keep unchanged**; the web uses it until 3.1 | – |
| `expenses` | `expenses` | `writableByMe()` | 3 |
| | `expense(id)` | `assertExpenseReadable` | 1, 4 (read) |
| | `createExpense` | `assertTripEditable(input.tripId)`; `userId` from `me()` | 5, 6 |
| | `updateExpense`, `deleteExpense` | `assertExpenseEditable`; if `tripId` changes also `assertTripEditable(input.tripId)` | 1, 4 (write refused), 5 (incl. `REJECTED` editable, `RECEIVED` locked) |
| | remove `validateTripStatus` | replaced by `assertTripEditable` | – |
| `receipts` | `receipts`, `receipt` | `where: { Expense: readableByMe('expense') }` | 1, 3, 4 (read) |
| | `createReceipt`, `updateReceipt`, `deleteReceipt` | `assertExpenseEditable(expenseId)`; never use the client URL | 4 (write refused), 5 |
| | `createUploadUrl` | `me()` | 3 |
| | `createExpense` / `updateExpense` receipt URL (open from Phase 0) | accept only a new upload under `receipts/pending/`, or the expense's current URL | `'a member cannot attach another receipt's file to their expense'` |
| `workEntries` | `workEntries`, `workEntriesByUser`, `workEntry(id)` | `readableByMe()` | 1, 2, 3, 4 (read) |
| | `create/update/deleteWorkEntry` | `writableByMe()`; `userId` from `me()` | 2, 4 (write refused), 6 |
| `projects` | `projects`, `project(id)`, `projectsByUser` | `organizationId: me().organizationId`. `Project.organizationId` is nullable: before you start, run `select count(*) from "Project" where "organizationId" is null` on `dev` and `main`. Those projects disappear after this; fix them in the data, not in the rule | 1, 3 |
| | `create/update/deleteProject` | create: `organizationId` from `me()`; update/delete: admin only, `assertProjectWritable` | 1, 6 |
| `customers` | all | `organizationId: me().organizationId` (use existing `ownOrg()` in `customer(id)`, `updateCustomer`, `deleteCustomer` too) | 1, 3, 6 |
| `rates` | all | A `Rate` has three optional owners. Org scope: `OR: [{ organizationId: o }, { customer: { organizationId: o } }, { user: { organizationId: o } }]` with `o = me().organizationId`. `ratesByCustomer` checks the customer is in own org | 1, 3 |
| `dashboard` | `dashboard` | `me()` | 3 |
| `organizations` | `organizations` | `@requireSignedIn`; resolves only `id`, `name`, `regnr`, `description` for non-superusers | `'a user without membership can list organizations'`, `'listing organizations does not reveal their members'` |
| | `organization(id)` | superuser, or `id === me().organizationId` | 1 |
| | `createOrganization` | superuser only (normal users use 2.1b) | `'a member cannot create an organization directly'` |
| | `update/deleteOrganization` | superuser; `audit()` the delete | `'an admin cannot delete their organization'` |
| `sectors`, `expenseCategories` | writes | superuser (`me().isSuperuser`) | `'a member cannot change sectors'`, `'an admin cannot change expense categories'` |

### 2.4b Public shared report returns a closed type — seam A (moved from 3.5)

Must be done **before 2.5**. Today `SharedTripReportCell.tsx` reads `user { homeAddress bankAccount iban … }`
through `Trip`. The field guards in 2.5 call `me()`, which throws for a signed-out viewer, so the shared link would
fail. A closed type has no `User` to guard.

`sharedTripReport` must not return a `Trip`, because a `Trip` links to the rest of the graph. Create a
dedicated type with exactly the fields `web/src/components/SharedTripReportCell/SharedTripReportCell.tsx`
uses today, and no relations:

```graphql
type SharedTripReport {
  name: String!
  description: String
  startDate: DateTime!
  endDate: DateTime!
  approvedDate: DateTime
  reimbursementStatus: ReimbursementStatus!
  transactionId: String
  secondaryCurrency: String
  projectName: String
  owner: SharedTripOwner!
  expenses: [SharedTripExpense!]!
}

type SharedTripOwner {
  firstName: String
  lastName: String
  email: String
  homeAddress: String
  workAddress: String
  bankAccount: String
  iban: String
  swiftBic: String
  internationalAccountName: String
  internationalBankAddress: String
}

type SharedTripExpense {
  date: DateTime!
  description: String
  merchant: String
  categoryName: String
  nokAmount: Float!
  secondaryAmount: Float
  kwh: Float
  scope1Co2Emissions: Float!
  scope2Co2Emissions: Float!
  scope3Co2Emissions: Float!
  totalCo2Emissions: Float!
  receiptUrl: String
}

type Query {
  sharedTripReport(token: String!): SharedTripReport @skipAuth
}
```

Slices (signed out: `mockCurrentUser(null)`):

1. `'anyone with the link can see the report, the owner's payment details and the expenses'` — fixed literal values from the scenario.
2. `'the shared report contains only the documented fields'` — `Object.keys(report).sort()` and `Object.keys(report.owner).sort()` equal the lists in the type above (this is what stops graph walking).
3. `'an unknown link shows nothing'` → `null`.
4. `'a revoked link shows nothing'`.
5. `'a link stops working once the trip is reimbursed'`.

Green: build the object by hand from one Prisma query with `select`. Update the web cell to the new field
names (manual check: open a shared link signed out).

### 2.5 The graph cannot be walked to other users' data — seam A

Test the relation resolvers through their exported resolver objects (`User.iban({}, { root })`,
`Project.trips({}, { root })`, …), each as one access rule. Slices:

1. `'a member cannot see another member's IBAN'` — signed in as `memberA2`, `User.iban({}, { root: memberA1 })` → `null`.
2. `'an admin can see a member's IBAN in their organization'` (needed to pay out).
3. `'an admin cannot see the IBAN of a user in another organization'` — `adminB`.
4. `'a member cannot see another member's home address'`.
5. `'a project shows a member only their own trips'` — `memberA2`, `Project.trips` on `memberA1`'s project → `[]`.
6. `'a project shows an admin all trips in it'`.
7. `'a member cannot list the users of their organization'` — `Organization.users` → `[]`.
8. `'a member cannot reach another member's trips through the user'` — `User.trips` → `[]`.
9. `'a project shows a member only their own expenses'` — `Project.expenses`, filtered with `readableByMe()`.
10. `'a rate shows a member only their own work entries'` — `Rate.workEntries`, filtered with `readableByMe()`.

Rule: **every relation that returns user-owned rows (trips, expenses, receipts, work entries, users) either filters
with `readableByMe()` / `canSeePrivate` or is deleted.** There are 14 `*RelationResolvers` objects in
`api/src/services`; go through every field.

- Delete `Sector.expenses` and `ExpenseCategory.expenses` (SDL and resolver). They return every expense in every
  organization, any member can read sectors, and the web does not use them. Deleting has no test (there is no
  behaviour left); seam C keeps listing what exists.

Green, field-level guard example in `api/src/services/users/users.ts`:

```ts
const canSeePrivate = (root) =>
  root.id === context.currentUser?.dbUserId || isOrgAdmin(root.organizationId)

export const User: UserRelationResolvers = {
  iban: (_args, { root }) => (canSeePrivate(root) ? root.iban : null),
  // ...same for bankAccount, swiftBic, internationalAccountName, internationalBankAddress,
  //    homeAddress, homeLatitude, homeLongitude...
  trips: (_args, { root }) =>
    canSeePrivate(root) ? db.user.findUnique({ where: { id: root.id } }).Trip() : [],
}
```


### Phase 2 done when

Every PR: the whole suite is green, each new slice was seen red first, and submitting and withdrawing a trip still
works in the browser.

**2A**

- [ ] The 2.1 slices exist; old tests use the new `signInAs` shape.
- [ ] Before merging to `master`: run the backfill one last time on `main` and `dev`, then check that
      `select id, email, status, role, "isSuperuser" from "User" where status = 'ACTIVE' and role is null;`
      returns nobody who should have access.
- [ ] After merging: **never run the backfill again.** Clerk metadata goes stale from here, and a re-run would
      give back roles that were removed in the app.

**2B**

- [x] The 2.1b and 2.2 slices exist; seam C lists `@requireSignedIn` fields and `createOrganization`.
- [ ] Manual: a new user creates an organization; a second user asks to join, waits, is approved, gets in.

**2C**

- [x] Every row in the 2.4 table has its listed slices.
- [x] `grep -rn "where: { id }" api/src/services` reviewed: every remaining hit is on a non-user-owned
      model (sector, expense category), inside a helper that already checked access, or in `suppliers.ts`
      (removed in Phase 4).
- [x] No service reads `userId` or `organizationId` from `input` (except `suppliers` and superuser user management).
- [ ] Manual: submit and withdraw a trip; edit an expense; upload and delete a receipt; an admin opens a member's trip.
      (Owner's first check found removing a receipt showed "Not found": the expense forms passed the expense id to
      `deleteReceipt`. Fixed in 4cb1f26.)

**2D**

- [x] The 2.4b and 2.5 slices exist; every relation resolver field was reviewed against the 2.5 rule.
      (2.4b slices 3–5 and 2.5 slice 7 passed from the start: they protect behaviour that already held.)
- [x] Manual: open a shared link signed out; it shows the report and the owner's payment details.
- [x] Manual: submit and withdraw a trip. (Needed 1594d8b: the trip page refetched `FindTripById` without `$id`, so
      it kept showing the Reimburse button after a submit.)

---

## 7b. Phase M – Several organizations per user

Goal (D10): a user can be a member of one organization and admin of another, create an organization at any time,
ask to join more, and switch between them. Do it **after Phase 2** and **before 3.4** (3.4's mutations act on a
membership). 3.1 can go before or after. One PR for the API (M1), one for the web (M2), plus the clean-up migration
(M3) once M1–M2 are live.

### Why not Clerk Organizations

Decided with the owner on 2026-12-08:

- In Clerk, users can ask to join only through verified email domains ("automatic suggestion"), and admins approve
  only inside Clerk's `<OrganizationSwitcher />`. Our flow is "list organizations, ask to join one, admin approves"
  (D5, D6), and users have Gmail-type addresses.
- Clerk would hold memberships and roles again, against D1. That needs webhook sync to the database and brings back
  the drift the backfill cleaned up.
- The move to a Clerk production instance (section 11) would also have to relink organization ids.

Clerk stays identity only. Email invitations, if wanted, are a separate follow-up (section 11).

### The active organization

Stored in a new column `User.activeOrganizationId` (nullable). Rules:

1. Creating an organization makes it active.
2. `switchOrganization(organizationId)` makes it active; allowed only for an `ACTIVE` membership. So "the last one
   the user used" is whatever is stored.
3. Approving a join request makes that organization active **only if the user has no usable active organization**.
   Otherwise the new one appears in the switcher; an admin's approval must not move someone mid-work.
4. When `getCurrentUser` finds that the stored organization is not an `ACTIVE` membership any more (deactivated,
   removed), it falls back to the first organization the user created where they are `ADMIN`, then to their oldest
   `ACTIVE` membership. It does not write the fallback (no writes in the read path); the next switch or create does.
5. A user with no `ACTIVE` membership gets `organizationId: null`, `role: null`, `roles: []`, and `status: 'PENDING'`
   if any request is waiting (so the onboarding page shows "waiting for approval"), else `null`.

Two browser tabs share the active organization. Accepted: the alternative (an organization header on every request)
needs a custom Apollo link and is not worth it now.

### Schema (follow `docs/database-workflow.md`: expand now, contract later)

```prisma
model Membership {
  id             Int          @id @default(autoincrement())
  userId         Int
  User           User         @relation(fields: [userId], references: [id], onDelete: Cascade)
  organizationId Int
  Organization   Organization @relation(fields: [organizationId], references: [id])
  role           USER_ROLE?
  status         USER_STATUS  @default(PENDING)
  createdAt      DateTime     @default(now())
  updatedAt      DateTime     @updatedAt

  @@unique([userId, organizationId])
  @@index([organizationId, status])
}
```

Add the back-relations (`Membership Membership[]`) on `User` and `Organization`.

- **M1 migration (expand):** create `Membership`; add `User.activeOrganizationId`; copy one row per user
  (`insert into "Membership" ("userId", "organizationId", role, status) select id, "organizationId", role, status from "User"`);
  set `activeOrganizationId = organizationId` for `ACTIVE` users. Make `User.organizationId` nullable. Keep the old
  columns; nothing reads them after M1.
- Check after migrating `dev` and `main`: the number of `Membership` rows equals the number of `User` rows with an
  `organizationId`.
- **M3 migration (contract), a later PR once M1–M2 are live:** drop `User.organizationId`, `User.role`,
  `User.status`. Rolling back code past M1 after this is impossible; that is why it waits.
- `isSuperuser` and bank/profile details stay on `User` (they are about the person, not a membership).

### API (M1) — seams A, B, C

- `getCurrentUser` reads the active membership (rules above). `CurrentUser` keeps its shape; only the source
  changes (2.1 prepared this).
- `myMembership` becomes `myMemberships: [Membership!]! @requireSignedIn` (each with organization, role, status).
  Update the seam C list from 2.2.
- `switchOrganization(organizationId: Int!): Membership! @requireSignedIn` (add to the seam C list).
- `onboardCreateOrganization`: any signed-in user, any time. Creates the organization, an `ADMIN`/`ACTIVE`
  membership, and makes it active, in one transaction. Rename it `createMyOrganization` if the web is touched anyway.
- `requestToJoinOrganization(organizationId)`: refused if a membership with that organization already exists (any
  status). `cancelJoinRequest(organizationId: Int!)` deletes the `PENDING` membership.
- Approval (`updateUserStatus`, later 3.4's `approveJoinRequest`) acts on the membership in the **admin's active
  organization**, then applies rule 3.
- `users.ts`: `usersByOrganization`, `assertCanManage`, `Organization.users` go through `Membership`.
- `canSeePrivate` (2.5) and `assertSameOrgUser` (2.3): the target must have a membership in the caller's **active**
  organization; `root.organizationId` no longer says where a user belongs.
- Delete the `(until Phase M)` tests from 2.1b and the checks they protect.

Fixtures: in `authz.scenarios.ts`, add a `Membership` row for every user, and a user `multi` who is `ACTIVE`
`MEMBER` of A and `ACTIVE` `ADMIN` of B, active organization A.

Slices, in this order:

1. `'an active member can create a second organization, which becomes active'` — seam B: new `organizationId`, `roles: ['admin']`.
2. `'an active member can ask to join another organization and keeps working in their current one'` — seam B unchanged.
3. `'a user cannot ask twice to join the same organization'`.
4. `'a user can switch to an organization where they are an active member'` — seam B gives that organization and role.
5. `'a user cannot switch to an organization where they are waiting or not a member'`.
6. `'a user is admin in one organization and only a member in another'` — `multi` active in A cannot approve join requests; after switching to B they can.
7. `'switching organizations changes which trips an admin sees'` — `multi` in B sees org B's trips, in A only their own.
8. `'approving a join request makes it the active organization only if the user had none'` — two cases.
9. `'a user whose active organization was deactivated falls back to the organization they created'` — seam B.
10. `'deactivating a member in one organization leaves their other memberships alone'`.
11. `'cancelling a join request leaves the user's other memberships alone'`.

### Web (M2) — manual check

- Organization switcher in `AppSidebar.tsx` (shadcn `DropdownMenu`): lists `ACTIVE` memberships from
  `myMemberships`, calls `switchOrganization`, then `await reauthenticate()`, clears the Apollo cache (data from the
  old organization must not show), and navigates home.
- "Create organization" and "Join an organization" in the switcher menu, reachable after onboarding. Reuse
  `NewOrganization` (onboarding mode) and `OnboardingCell` on a route inside the signed-in set.
- Show waiting requests with "Cancel request".
- Rename `onboardCreateOrganization` to `createMyOrganization` (7c, item 10).
- Manual: create a second organization; ask to join a third; switch; check that each organization shows its own
  trips, projects and users, and that the admin menu shows only where you are admin.

### Phase M done when

- [x] All slices green (some green on first run, see "M1 state"); seam C lists updated.
- [x] No service or resolver reads `User.organizationId`, `User.role` or `User.status`
      (`grep -rn "organizationId" api/src/services` reviewed).
- [ ] Migration checked on `dev` and `main` (row counts above). `dev`: 17 memberships for 14 users with an organization
      (3 second memberships), 0 missing (2026-12-10). `main`: at release, see "Releasing" at the top.
- [x] Manual checks above done (M2 merged, PR #72; clicked through by the owner).
- [x] M3 (contract migration) merged as its own PR (#73; see "M3 state" at the top).

---

## 7c. Phase MR – Fixes from the M1 review

Found by the review of `auth-phase-m1` (2026-12-09), each checked against the code. Do these **on the M1 branch,
before M1 is merged** (1–4 at least): 1 and 3 are cross-organization leaks that M1 opened. Same loop as section 4:
one test per behaviour, seen red, then the fix.

### Bugs — seam A unless noted

1. **User-owned rates leak across organizations** (`api/src/lib/authz.ts`, `rateInOrg`). The user branch is
   `{ user: { Membership: { some: { organizationId: o } } } }`, any status. A rate owned by user U counts as "in" every
   organization U has a membership in, even a `PENDING` one. Any active member of A can then read, update and delete
   U's rate (`rates.ts` has no admin check), and an admin of A reads U's org-B work entries through it
   (`IN_ORG.workEntry`). The record's organization must come from the record, not the owner (comment above `rateInOrg`).
   Decide: a user-owned rate needs its own organization (e.g. set `Rate.organizationId` when created), or drop the user
   branch.
   Slices: `'a member cannot see a rate owned by a user who only asked to join their organization'`,
   `'an admin cannot read work entries another organization owns through a user rate'`.
2. **Superusers lose the Users page outside their active organization** (`users.ts`, `User.status` /
   `User.organizationId` / `User.organization`, and `assertCanManage` / `updateUserStatus` via `membershipHere`).
   These resolve against the caller's active organization, so a superuser listing another organization through
   `usersByOrganization` gets `status: null` for everyone and `Users.tsx` filters them all out. A superuser can also no
   longer approve outside their active organization, although the matrix says "✓ any org". Fix: resolve against the
   organization being viewed (`usersByOrganization` passes it down, or return the membership as its own field), and let
   a superuser act on the membership in a named organization.
   Slices: `'a superuser sees the status of users in any organization'`,
   `'a superuser can approve a join request in any organization'`.
3. **A join request exposes the requester to the admin** (`users.ts`, `membershipHere` accepts any status). An admin
   of A can read the bank details and home address (`canSeePrivate`) of a user who only *asked* to join A while working
   in B, and overwrite their person-level `email`, `username`, addresses through `updateUser`, which B then sees.
   Fix: require an `ACTIVE` membership for private fields and `updateUser`; allow `PENDING` only for approval
   (and the name/email the admin needs to decide).
   Slices: `'an admin cannot see the bank details of someone who only asked to join'`,
   `'an admin cannot change the profile of someone who only asked to join'`.
4. **Organization counts double up** (`superuser.ts`, `managedOrganizations`). Trip and expense counts follow the
   owner's memberships, so a user in two organizations is counted in both. Count by the record's organization
   (`IN_ORG.trip` / `IN_ORG.expense`: the project's organization).
   Slice: `'organization counts include only trips filed in that organization'`.
5. **Approval can move a user mid-work** (`users.ts`, `updateUserStatus`, rule 3). A stale stored active organization
   counts as "none", even when rule 4's fallback would give a usable one. Fix: "usable" = what `getCurrentUser` would
   resolve to (share that logic).
   Slice: `'approving a join request does not move a user whose fallback organization is usable'`.
6. **Double-submitted join request returns a raw database error** (`onboarding.ts`, `requestToJoinOrganization`).
   Check-then-insert races; the second insert hits `Membership_userId_organizationId_key` (P2002, a 500). Catch it and
   throw the same `ForbiddenError`. No test (a race); fix by inspection.

### Smaller things — no new tests unless noted

7. **Too many queries per user row** (`users.ts`): up to ~11 identical `membershipHere` lookups per `User` (8 private
   fields + `organizationId`, `status`, `organization`). Look the membership up once per root (memoize per request,
   or fetch with the user).
8. **Repeated code**: `orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]` in five places (`auth.ts`, `onboarding.ts`,
   `superuser.ts` ×2, `scripts/makeSuperuser.ts`) → one constant. "Is there an `ACTIVE` membership in org X" is worked
   out in `auth.ts`, `switchOrganization` and `updateUserStatus` → one helper (pairs with 5). In
   `requestToJoinOrganization`, `membershipsOf` runs twice.
9. **`signInAs` drifts from `getCurrentUser`** (`authz.testHelpers.ts`): for a deactivated user it returns
   `status: 'INACTIVE'` where seam B gives `null`, and it skips the rule-4 fallback. No test depends on it today. Make
   it mirror rule 5, or build it from `getCurrentUser`.
10. **Docs and naming**: section 4.4 still describes `signInAs(user, clerkRoles)`; add `multi`, `seenAs` and the new
    `signInAs(user, organizationId?)`. Rename `onboardCreateOrganization` to `createMyOrganization` in M2 (the web is
    touched there anyway).

### Phase MR done when

- [x] 1–4 fixed with their slices seen red, before M1 is merged.
- [x] 5–6 fixed.
- [x] 7–10 done; the rename in 10 moved to the M2 list (section 7b).

---

## 8. Phase 3 – Server-owned flows

### 3.1 Reimbursement review — seam A, then seam C

New SDL in `api/src/graphql/trips.sdl.ts`. Also add `REJECTED` to the GraphQL `ReimbursementStatus` enum, and
delete `updateReimbursementStatus` once the web no longer calls it:

```graphql
type Mutation {
  submitTripForReimbursement(id: Int!): Trip! @requireAuth
  withdrawReimbursementRequest(id: Int!): Trip! @requireAuth
  approveReimbursement(id: Int!, transactionId: String): Trip! @requireAuth(roles: ["admin"])
  rejectReimbursement(id: Int!, reason: String!): Trip! @requireAuth(roles: ["admin"])
  confirmReimbursementReceived(id: Int!): Trip! @requireAuth
}

type Query {
  tripsForReview(status: ReimbursementStatus): [Trip!]! @requireAuth(roles: ["admin"])
}
```

Add a seam C row in `authCoverage.test.ts` for each `roles: ["admin"]` field.

Slices, one per arrow in the state machine and one per forbidden case. Write them in this order:

1. `'a member can submit their trip for reimbursement'` — `NOT_REQUESTED` → `PENDING`.
2. `'a member cannot submit another member's trip'`.
3. `'a member can withdraw their pending request'` — `PENDING` → `NOT_REQUESTED`.
4. `'an admin can approve a pending request in their organization'` — → `REIMBURSED`, `approvedDate`, `reviewedAt`, `transactionId` set, `shareToken` cleared.
5. `'a member cannot approve their own request'` — refused even if the SDL directive were missing (service checks `isOrgAdmin`).
6. `'an admin cannot approve a request in another organization'`.
7. `'an admin cannot approve a trip that was never submitted'` — `NOT_REQUESTED` → refused.
8. `'an admin can reject a pending request with a reason'` — → `REJECTED`, `rejectionReason` stored.
9. `'a request cannot be rejected without a reason'` — empty / whitespace reason → refused.
10. `'a rejected trip can be edited by its owner'` — `updateExpense` on it succeeds.
11. `'resubmitting a rejected trip clears the rejection reason'`.
12. `'a member can confirm a reimbursed trip was received'` — `REIMBURSED` → `RECEIVED`.
13. `'a received trip cannot be edited'`.
14. `'a request cannot be approved twice'` — two `approveReimbursement` calls; the second is refused.
15. `'the review list shows an admin the pending requests of their organization only'` — `tripsForReview` as `adminA` contains `memberA1`'s pending trip and nothing from org B.
16. `'every reimbursement decision is recorded in the audit log'` — after approve and after reject, one `AuditLog` row each (`action: 'trip.approve'` / `'trip.reject'`).

Green guidance — implement the state machine from §3 in one place:

```ts
const TRANSITIONS = {
  submit:   { from: ['NOT_REQUESTED', 'REJECTED'], to: 'PENDING',       who: 'owner' },
  withdraw: { from: ['PENDING'],                   to: 'NOT_REQUESTED', who: 'owner' },
  approve:  { from: ['PENDING'],                   to: 'REIMBURSED',    who: 'admin' },
  reject:   { from: ['PENDING'],                   to: 'REJECTED',      who: 'admin' },
  confirm:  { from: ['REIMBURSED'],                to: 'RECEIVED',      who: 'owner' },
} as const
```

- "owner" = `trip.userId === me().dbUserId`. "admin" = `isOrgAdmin(tripOwner.organizationId)`.
- Use a conditional update so two clicks cannot both succeed (slice 14):
  `db.trip.updateMany({ where: { id, reimbursementStatus: { in: from } }, data })`; if `count === 0` throw.
- Add `rejectionReason`, `reviewedAt` to the `Trip` GraphQL type.

Web changes (manual check, not under test):

- `ExpenseTable.tsx`, `ExpenseDetails.tsx`: use `submitTripForReimbursement` / `withdrawReimbursementRequest`.
- `ExpenseActions.tsx`, `Expense.tsx`, `ExpenseTable.tsx`: "can edit" becomes
  `['NOT_REQUESTED', 'REJECTED'].includes(status)`.
- Show `rejectionReason` on the trip page when `REJECTED`, with a "Resubmit" button.
- New admin page "Reimbursement requests" (inside the `roles={['admin']}` route set) using
  `tripsForReview`, opening the trip report read-only, with Approve / Reject (reason dialog).
- Hide edit/delete controls when `trip.userId !== currentUser.dbUserId` (3.2).

### 3.2 Admin read-only view of a member's trip

Covered by 2.4 (slice 4 for trips/expenses). Web: hide edit/delete controls for non-owners (manual check).
**Done in PR #77 (web only, not browser-checked):** the trip page passes `isOwner` (`trip.userId === currentUser.dbUserId`) to
`ExpenseDetails` → `ExpenseTable` → `ExpenseActions`; non-owners (admins) see no Reimburse/Open buttons and no Edit/Delete on
expenses ("Only the trip owner can modify this expense"). `Expense.tsx` does the same via `expense.user.id`. The trips list
only ever shows the caller's own trips, so it needed no change.

### 3.3 Onboarding — moved to 2.1b

### 3.4 User and membership management — seam A, then seam C

Built on Phase M: every mutation below acts on the target's `Membership` in the admin's **active organization**.

Replace the old user mutations in `api/src/graphql/users.sdl.ts` (`updateUserRole` and `createUser` went in 2.1b):

| Remove | Replace with | Who |
|---|---|---|
| – | `setMemberRole(userId: Int!, role: USER_ROLE!)` | org admin (same org), superuser |
| `updateUserStatus` | `approveJoinRequest(userId: Int!, role: USER_ROLE!)` (PENDING → ACTIVE) | org admin, superuser |
| | `rejectJoinRequest(userId: Int!)` (deletes the PENDING row) | org admin, superuser |
| | `deactivateMember(userId: Int!)` / `reactivateMember(userId: Int!)` | org admin, superuser |
| `updateUser` | `updateMyProfile(input: UpdateMyProfileInput!)` (name, addresses, coordinates only) | self |
| `deleteUser` | keep, superuser only | superuser |

Update the seam C tests in `authCoverage.test.ts` for the removed and added fields.

Slices:

1. `'an admin can approve a join request in their organization'` — then seam B: the user gets `roles: ['member']`.
2. `'an admin cannot approve a join request for another organization'`.
3. `'a member cannot approve join requests'`.
4. `'an admin can reject a join request'` — `myMembership` for that user is `null` afterwards.
5. `'an admin can promote a member to admin'`.
6. `'an admin cannot change their own role'`.
7. `'the last active admin of an organization cannot be demoted'` — e.g. `superuser` tries to demote `adminA` while they are the only admin.
8. `'the last active admin of an organization cannot be deactivated'`.
9. `'a deactivated member is refused everywhere'` — after `deactivateMember`, seam B gives `roles: []` and `expenses()` as that user is refused.
10. `'a superuser can manage members of any organization'`.
11. `'a member can update their own address'` / `'updateMyProfile cannot change bank details or status'`.
12. `'every membership change is recorded in the audit log'`.

`isSuperuser` can only be changed by `scripts/makeSuperuser.ts`; no mutation takes it as input (seam C:
assert no input type has an `isSuperuser` field).

Web (manual check): `Users.tsx`, `UserManagement.tsx`, `User.tsx`, `EditUserCell.tsx`, `Address.tsx`
(→ `updateMyProfile`).

**Done on branch `auth-phase-3-4`** (see "3.4 state" in Start here). Admins no longer edit other users' names or
email (only superusers, via Manage users); `deleteUser` no longer removes a membership, use `deactivateMember`.

### 3.5 Public shared report — moved to Phase 2 (2.4b, PR 2D)

### Phase 3 done when

- [x] All slices green, each seen red first; seam C lists updated deliberately. (3.1, 3.4)
- [ ] Manual: submit → reject → edit → resubmit → approve → confirm received, in the browser.
- [ ] Manual: an admin can reject a join request, change a role, and deactivate a member.

---

## 9. Phase 4 – Cleanup (after all behaviour is in place)

No new behaviour, so no new tests. The whole suite must stay green after each item.

**Done on branch `auth-phase-4`** (see "Phase 4 state" in Start here), except the Clerk metadata item.

- Delete `api/src/graphql/roles.sdl.ts` (the `Role` table was dropped).
- Delete `api/src/graphql/suppliers.sdl.ts`, `api/src/services/suppliers/` and every remaining `Supplier`
  reference, including `Organization.suppliers` and `Expense.supplier`: there is no `Supplier` model. Run `yarn cedar type-check` after.
- Remove the code from `api/src/services/.keep` and `api/src/graphql/.keep`.
- `api/src/services/flights/` has both `flight.ts` and `flights.ts`, each exporting `submitFutureFlights`. Find
  out which one is used and delete the other.
- ~~Delete `scripts/backfillRolesFromClerk.ts` with its test and scenarios.~~ Done in M3.
- Remove the `console.log` of `currentUser` in `api/src/services/projects/projects.ts`.
- Set `loggerConfig.options.data` to `false` in `api/src/functions/graphql.ts` so mutation inputs (bank
  details) are not logged in production.
- One week after Phase 2 is live: in the Clerk dashboard remove the `metadata` claim from the session token
  template, and clear `roles` / `organizationId` from every user's `publicMetadata` (one-off script,
  dry-run first). The app no longer reads them.
- Update `CLAUDE.md` "Accessing authentication" to point at `src/lib/authz.ts`, the seams in section 4 and
  this document.
- Record decision D1 as an ADR in `docs/adr/0001-membership-in-database.md`.

---

## 10. Rollout order

| Step | What | State |
|---|---|---|
| 1 | Phase 0 (emergency fixes) | Done |
| 2 | Phase 1 (migrations, scripts, dual-write) | Done |
| 3 | Backfill on production | Done |
| 4 | PR 2A (roles from the database). Last backfill right before it reaches `master`. | Live (2026-12-09) |
| 5 | PR 2B (onboarding, directives) and PR 2C (service access), in either order | Live (2026-12-09) |
| 6 | PR 2D (closed shared report, graph) | Live (2026-12-09) |
| 7 | Phase M: M1 (API + expand migration), MR (review fixes, section 7c, on the M1 branch), M2 (web switcher). 3.1 may go before this. | Live (2026-12-09) |
| 8 | Phase 3 PRs (reimbursement review, then user management 3.4, which needs Phase M). Can be split. | 3.1/3.2 PR #77; 3.4 on its branch |
| 9 | M3 contract migration, once M1–M2 are live and checked. | In `development` (#73); run the guard query on `main` first |
| 10 | Phase 4 cleanup, and the Clerk metadata removal one week after step 6 (all of Phase 2 live, so not before 2026-12-16). | Cleanup on `auth-phase-4` |

Every PR description lists the slices it adds (test names). A reviewer checks that each behaviour change
in the diff has a matching test.

**Rollback is not free.** Never roll back a migration on `main`; ask the owner (Neon point-in-time restore, see
`docs/database-workflow.md`). And rolling back code is only partly safe:

- To before Phase 1: the old code cannot read `PENDING`. Also run
  `UPDATE "User" SET status = 'INACTIVE' WHERE status = 'PENDING';`
- From 2B to before it: users who onboarded after 2B have no Clerk role. Rolling back to 2A is safe (roles come from
  the database); rolling back past 2A gives them no access.
- From M1 to before it: the old columns are still filled for users who existed before M1, but memberships created
  after M1 (second organizations, new joins) are invisible to the old code. After M3, rolling back past M1 is not
  possible.

---

## 11. Out of scope / follow-ups

- **Email invitations** (an admin invites someone by email instead of waiting for a join request). Not Clerk
  Organizations (see 7b); we would send the email ourselves. Decide after Phase M.

- **Move production to a Clerk production instance** before real users arrive, preferably after Phase 2. Every
  account gets a new Clerk id, so `User.clerkId` must be relinked, including the owner's superuser row.

- **Receipt files are public-read** in GCS (`docs/gcs-bucket-setup.md`). Anyone with a URL can open a
  receipt. Follow-up: make the bucket private and serve short-lived signed read URLs from an
  authorized resolver.
- **Self-approval:** an admin can approve their own reimbursement request. Allowed for now (small orgs
  may have one admin) and recorded in `AuditLog`. Revisit if needed.
- **Who may create/edit customers and rates** inside an org: kept as today (any active member),
  only scoped to the org. Decide later whether to restrict writes to admins. Decided for projects
  (2026-12-31): any active member creates, only an admin updates or deletes.
- **CI:** there is none (`docs/database-workflow.md`). The tests only protect the app if someone runs them.
  Adding a GitHub Actions workflow with `TEST_DATABASE_URL` pointing at the Neon `test` branch is
  strongly recommended, ideally before Phase 2.
- **Automated tests for HTTP functions and the web UI** (`flightEmissions`, onboarding pages, review page):
  not covered by the agreed seams. Agree a new seam first if wanted.
- Expiry for share links (e.g. a `shareTokenCreatedAt` column and a 30-day limit).
- Rate limiting on the GraphQL endpoint and on `sharedTripReport` (token guessing is not realistic with
  UUIDs, but cost-heavy resolvers like `submitFutureFlights` could be abused by a signed-in user).
