# Auth hardening plan

Step-by-step plan for making authentication and authorization in EcoExpense safe.
It is written so a developer who is new to the codebase can implement it in order, **test first**.

- Background findings: `docs/auth-issues.md` (first scan) and section 2 below (second review).
- Database rules you must follow while doing this: `docs/database-workflow.md`.
- Testing method: `.claude/skills/tdd/` (read `SKILL.md`, `tests.md`, `mocking.md` before you start).
- Work on the `development` branch. One PR per phase (Phase 0 may be split further).

## Status (2026-12-07)

| Part | State |
|---|---|
| Step T (test harness) | Done |
| Phase 0 | Code and tests done, committed locally on `development`. **Not pushed or deployed.** Manual browser checks and the production SQL check (0.4) remain. |
| Phase 1 | Code and tests done on branch `auth-phase-1`. **Migrations not applied to `dev`; not pushed.** |
| Phases 2–4 | Not started |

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

### Glossary

- **Trip** – a set of expenses. In the UI it is also called a *trip report*; it is what a user submits for reimbursement.
- **Reimbursement request** – a trip whose `reimbursementStatus` is `PENDING`.
- **Membership** – the user's `organizationId` + `role` + `status` in the `User` table.
- **Active member** – `status = ACTIVE` and `role` is set.
- **Pending user** – has requested to join an organization; `status = PENDING`, `role = null`.

---

## 2. What is wrong today (summary)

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
| Create organization (becomes its admin) | ✗ | ✓ (only if no membership yet) | ✗ | ✗ | ✓ (platform admin) |
| Request to join an organization | ✗ | ✓ (only if no membership yet) | ✗ | ✗ | – |
| Update / delete organization | ✗ | ✗ | ✗ | ✗ | ✓ |
| Trips / expenses / receipts / work entries: read | ✗ | ✗ | own | own + org | ✗ (unless admin of that org) |
| Trips / expenses / receipts / work entries: create, update, delete | ✗ | ✗ | own, only while trip is `NOT_REQUESTED` or `REJECTED` | own only (same rule) | ✗ |
| Submit / withdraw reimbursement request | ✗ | ✗ | own | own | ✗ |
| Approve / reject / mark paid | ✗ | ✗ | ✗ | org | ✗ |
| Confirm money received (`RECEIVED`) | ✗ | ✗ | own | own | ✗ |
| Create / revoke share link | ✗ | ✗ | own | own | ✗ |
| `sharedTripReport(token)` | ✓ (closed type, see 3.5) | ✓ | ✓ | ✓ | ✓ |
| Projects, customers, rates: read | ✗ | ✗ | org | org | ✗ |
| Projects, customers, rates: create/update/delete | ✗ | ✗ | org (current behaviour, see §11) | org | ✗ |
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

## 4. How to implement: test first (read before Phase 0)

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

**Not under automated test:** the `flightEmissions` HTTP function (0.8) and the web UI. Check these by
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

Scenario tests need a disposable database. `TEST_DATABASE_URL` in the root `.env` must point at the Neon
**`test`** branch (`docs/database-workflow.md`). It is wiped on every run.

```bash
yarn rw test api --testPathPattern=receipts
```

```bash
yarn rw test api --testPathPattern=receipts -t "cannot delete another member"
```

Use `--watch` while looping on one file.

### 4.4 Step T – the test harness (do this before Phase 0)

There is no behaviour to test yet; this step only builds the fixtures every later test uses.

Create `api/src/lib/authz.scenarios.ts` with two organizations and one user per role:

| Key | Org | Clerk metadata roles (Phase 0) | DB status | DB role / isSuperuser (from Phase 1) |
|---|---|---|---|---|
| `adminA` | A | `admin` | ACTIVE | ADMIN / false |
| `memberA1` | A | `member` | ACTIVE | MEMBER / false |
| `memberA2` | A | `member` | ACTIVE | MEMBER / false |
| `pendingA` | A | `member` | INACTIVE (PENDING from Phase 1) | null / false |
| `adminB` | B | `admin` | ACTIVE | ADMIN / false |
| `memberB` | B | `member` | ACTIVE | MEMBER / false |
| `superuser` | B | `member`, `superuser` | ACTIVE | MEMBER / true |

Give `memberA1` one project in org A, one trip in `NOT_REQUESTED` with one expense and one receipt, and one
trip in `PENDING` with one expense. Give `memberB` one trip with one expense.

Create `api/src/lib/authz.testHelpers.ts` with a helper that signs a scenario user in:

```ts
// Phase 0 shape. Update it in Phase 2 (2.1) to match the new CurrentUser type.
export const signInAs = (u, clerkRoles: string[] = []) =>
  mockCurrentUser({
    id: u.clerkId,
    dbUserId: u.id,
    organizationId: u.organizationId,
    status: u.status,
    roles: u.status === 'ACTIVE' ? clerkRoles : [],
  })
```

Existing test files (`trips.test.ts`, `expenses.test.ts`, `receipts.test.ts`, `users.test.ts`, …) keep their own
scenarios. Add the new behaviour tests in the **same** file, in a new `describe('access', …)` block that uses
`authz.scenarios.ts`. When an old generated test breaks because a guard now refuses it, fix the old test
(sign in as the right user); never loosen the guard.

Done when: `yarn rw test api` runs green with the new files present.

**Done.** 47 of 92 API tests were already failing and were repaired first. Redwood only loads the
`.scenarios` file named after the test file, so each test file re-exports `authz` from its own
scenarios file (`export { authz } from '../../lib/authz.scenarios'`).

---

## 5. Phase 0 – Emergency fixes (ship first, small PR)

Goal: close the holes that need no account or enable fraud, **without** changing the data model.
Roles still come from Clerk in this phase. Each sub-step lists its slices in order: write the test (red),
then make it pass (green) using the code guidance under it.

### 0.1 Only `sharedTripReport` is public — seam C

**Slice 1 – red:** create `api/src/graphql/authCoverage.test.ts`:

```ts
import fs from 'fs'
import path from 'path'

const fieldsWith = (predicate) => {
  const found: string[] = []
  for (const file of fs.readdirSync(__dirname).filter((f) => f.endsWith('.sdl.ts'))) {
    const { schema } = require(path.join(__dirname, file))
    for (const def of schema.definitions) {
      if (def.kind !== 'ObjectTypeDefinition' && def.kind !== 'ObjectTypeExtension') continue
      for (const field of def.fields ?? []) {
        if (predicate(field)) found.push(`${def.name.value}.${field.name.value}`)
      }
    }
  }
  return found.sort()
}

test('only the shared trip report is public', () => {
  const isPublic = (f) => f.directives?.some((d) => d.name.value === 'skipAuth')
  expect(fieldsWith(isPublic)).toEqual(['Query.sharedTripReport'])
})
```

It fails and lists the 11 public fields. **Green:** change `@skipAuth` to `@requireAuth` on:

- `api/src/graphql/expenses.sdl.ts`: `expenses`, `expense`, `createExpense`
- `api/src/graphql/receipts.sdl.ts`: `receipts`, `receipt`
- `api/src/graphql/trips.sdl.ts`: `createTrip`, `updateTrip`, `deleteTrip`
- `api/src/graphql/flight.sdl.ts`: `submitFutureFlights`
- `api/src/graphql/users.sdl.ts`: `updateUserRole`

### 0.2 Admin and platform fields require a role — seam C

**Slice 1 – red:** add to `authCoverage.test.ts`:

```ts
// next to fieldsWith(): return the field definition node for "Type.field"
const findField = (name: string) => {
  const [typeName, fieldName] = name.split('.')
  for (const file of fs.readdirSync(__dirname).filter((f) => f.endsWith('.sdl.ts'))) {
    const { schema } = require(path.join(__dirname, file))
    for (const def of schema.definitions) {
      if (def.name?.value !== typeName) continue
      const field = def.fields?.find((f) => f.name.value === fieldName)
      if (field) return field
    }
  }
  throw new Error(`${name} not found in any SDL`)
}

const rolesOf = (f) => {
  const d = f.directives?.find((d) => d.name.value === 'requireAuth')
  const arg = d?.arguments?.find((a) => a.name.value === 'roles')
  return arg ? arg.value.values.map((v) => v.value).sort() : []
}

test.each([
  ['Query.users', ['superuser']],
  ['Query.usersByOrganization', ['admin', 'superuser']],
  ['Mutation.updateUserStatus', ['admin', 'superuser']],
  ['Mutation.deleteUser', ['admin', 'superuser']],
  ['Mutation.updateOrganization', ['superuser']],
  ['Mutation.deleteOrganization', ['superuser']],
  ['Mutation.createSector', ['superuser']],
  ['Mutation.updateSector', ['superuser']],
  ['Mutation.deleteSector', ['superuser']],
  ['Mutation.createExpenseCategory', ['superuser']],
  ['Mutation.updateExpenseCategory', ['superuser']],
  ['Mutation.deleteExpenseCategory', ['superuser']],
  ['Query.tasks', ['superuser']],
])('%s requires roles %j', (name, roles) => {
  expect(rolesOf(findField(name))).toEqual(roles)
})
```

**Green:** add the `roles` argument to those fields' `@requireAuth`. Leave `createOrganization` as
`@requireAuth` (onboarding needs it). `Query.tasks` already passes; that is fine, it guards against regressions.

### 0.3 `updateUserRole` only sets up your own account, once (F1) — seam A

Onboarding calls this from the browser, so it cannot be made superuser-only yet. Mock Clerk at the top of
`users.test.ts`: `jest.mock('@clerk/express', () => ({ clerkClient: { users: { updateUser: jest.fn() } } }))`.

Slices, in this order (one red → green each):

1. `'a user cannot set another user's role'` — signed in as `memberA2` (no roles), target `memberA1.clerkId` → `ForbiddenError`.
2. `'a user who already has a role cannot change it'` — `memberA1` with roles `['member']` sets own role to `admin` → `ForbiddenError`.
3. `'superuser cannot be granted through onboarding'` — fresh user sets own role to `superuser` → `ForbiddenError`.
4. `'a user cannot become admin of an organization that has other users'` — fresh user in org A asks for `admin` → `ForbiddenError`.
5. `'a user cannot take a role in an organization they are not in'` — fresh user in org A asks for `member` of org B → `ForbiddenError`.
6. `'the creator of a new organization becomes its admin'` — fresh user who is the only user in a new org asks for `admin` → succeeds, and Clerk `updateUser` was called with `{ publicMetadata: { roles: 'admin', organizationId } }`.
7. `'the creator of a new organization is active'` — after slice 6, `getCurrentUser` (seam B) for that user returns `status: 'ACTIVE'` (needs 0.4 slice 3 first; if not done yet, do this slice after 0.4).

"Fresh user" = a `User` row created in the test with no Clerk roles.

Code guidance for green (build it up slice by slice, do not paste it all at once):

```ts
import { ForbiddenError } from '@redwoodjs/graphql-server'

export const updateUserRole: MutationResolvers['updateUserRole'] = async ({
  id,
  role,
  organizationId,
}) => {
  const caller = context.currentUser
  const callerRoles = [].concat(caller.roles ?? [])

  if (id !== caller.id) {
    throw new ForbiddenError('You can only set up your own account')
  }
  if (callerRoles.length > 0) {
    throw new ForbiddenError('Your account already has a role')
  }
  if (role !== 'member' && role !== 'admin') {
    throw new ForbiddenError('Invalid role')
  }

  const dbUser = await db.user.findUnique({ where: { clerkId: id } })
  if (!dbUser || dbUser.organizationId !== organizationId) {
    throw new ForbiddenError('You are not in this organization')
  }

  if (role === 'admin') {
    const others = await db.user.count({
      where: { organizationId, NOT: { id: dbUser.id } },
    })
    if (others > 0) {
      throw new ForbiddenError('Only the creator of a new organization can be its admin')
    }
    await db.user.update({ where: { id: dbUser.id }, data: { status: 'ACTIVE' } })
  }

  await clerkClient.users.updateUser(id, {
    publicMetadata: { roles: role, organizationId },
  })
  return db.user.findUnique({ where: { id: dbUser.id } })
}
```

### 0.4 Only active users get roles; no token claims leak (N3, N7) — seam B

Create `api/src/lib/auth.test.ts` using `authz.scenarios.ts`. Slices:

1. `'an unknown Clerk user has no roles'` — decoded `{ id: 'clerk_unknown', metadata: { roles: ['admin'] } }` → `roles: []`, `dbUserId: null`.
2. `'a user waiting for approval has no roles'` — `pendingA` with Clerk metadata `roles: ['member']` → `roles: []`.
3. `'an active member gets their roles and status'` — `memberA1` → `roles: ['member']`, `status: 'ACTIVE'`.
4. `'organization comes from the database, not the token'` — `memberA1` with `metadata.organizationId` = org B → `organizationId` = org A.
5. `'token claims are not copied into the current user'` — decoded token with `email`, `sid`, `foo: 'bar'` → result has exactly the keys `id`, `dbUserId`, `organizationId`, `status`, `roles` (`expect(Object.keys(result).sort()).toEqual([...])`).

Code guidance for green:

```ts
const metadata = decoded.metadata ?? {}
const active = dbUser?.status === 'ACTIVE'

return {
  id: clerkId,
  dbUserId: dbUser?.id ?? null,
  organizationId: dbUser?.organizationId ?? null,
  status: dbUser?.status ?? null,
  roles: active ? [].concat(metadata.roles ?? []) : [],
}
```

Delete the commented-out block below it (not a behaviour; do it in the same commit as slice 5).

> **Before deploying 0.4**: check that every real admin/superuser has an `ACTIVE` row in the
> production `User` table, otherwise they lose access. Ask the project owner to run
> `select id, email, status from "User" where status <> 'ACTIVE';` against `main` and confirm
> the list contains only people who are genuinely waiting for approval.

Manual check (web, not under test): the onboarding page shows "Your request to join is waiting for an
admin" when `useAuth().currentUser.status === 'INACTIVE'`.

### 0.5 User mutations (N1, N2, F2) — seam A

Slices:

1. `'a member cannot update another member's profile'` — `memberA2` calls `updateUser({ id: memberA1.id, … })` → `ForbiddenError`.
2. `'a member cannot change their own bank details through updateUser'` — `memberA1` calls `updateUser` with `iban: 'X'`; then `user` read as superuser (or `updateMyBankAccount` return value) shows the IBAN unchanged. Green: strip `bankAccount`, `iban`, `swiftBic`, `internationalAccountName`, `internationalBankAddress`, `status`, `organizationId`, `clerkId` from `input`.
3. `'a member can update their own address'` — must still pass (it is what `Address.tsx` does). Write it to protect existing behaviour; it may be green immediately, which is fine for a protecting test.
4. `'a new user record always belongs to the signed-in Clerk user'` — `createUser` with `clerkId: 'someone_else'` → the created user's `clerkId` equals the caller's `id`.
5. `'a new user record starts inactive'` — `createUser` with `status: 'ACTIVE'` → returned `status` is `INACTIVE`.
6. `'an admin cannot activate a user in another organization'` — `adminB` → `updateUserStatus({ id: pendingA.id })` → `ForbiddenError`. Also make `id` required (`Int!`) in the SDL.
7. `'an admin can activate a pending user in their organization'` — `adminA` → succeeds, status `ACTIVE`.
8. `'an admin cannot delete a user in another organization'` — `adminB` → `deleteUser({ id: memberA1.id })` → `ForbiddenError`.
9. `'an admin cannot list another organization's users'` — `adminB` → `usersByOrganization({ organizationId: A })` → `ForbiddenError`.
10. `'a superuser can list any organization's users'` — passes.

For the org check, compare the target's `organizationId` with `context.currentUser.organizationId` (from the DB since 0.4).

### 0.6 Trips and expenses belong to their owner (F4, N5, IDOR) — seam A

`trips.ts` already has `assertTripOwner`. Export it and reuse it. Slices (trips first, then expenses):

1. `'a member cannot update another member's trip'` — `memberA2` → `updateTrip(memberA1 trip)` → `ForbiddenError`.
2. `'a member cannot delete another member's trip'`.
3. `'a member cannot share another member's trip'` — `createShareLink` (check it is already green; keep the test).
4. `'a new trip always belongs to the signed-in user'` — `createTrip` with `userId: memberA2.id` while signed in as `memberA1` → returned `userId` is `memberA1.id`.
5. `'the trip list shows only my own trips'` — `memberA2` → `trips()` contains none of `memberA1`'s.
6. `'a member cannot approve their own reimbursement request'` — `memberA1` → `updateReimbursementStatus({ id: pendingTrip, reimbursementStatus: 'REIMBURSED' })` → returns `false` / throws, and the trip (read as owner) is still `PENDING`.
7. `'a member can submit and withdraw their own request'` — `NOT_REQUESTED` → `PENDING` → `NOT_REQUESTED` succeeds.
8. `'a member cannot change the status of another member's trip'`.
9. `'an admin can mark a pending request in their organization as reimbursed'`.
10. `'an admin cannot mark a request in another organization as reimbursed'` — `adminB`.
11. `'a member cannot read another member's expense'` — `memberA2` → `expense({ id })` → `null`.
12. `'a member cannot add an expense to another member's trip'` — `createExpense({ tripId: memberA1 trip })` as `memberA2` → `ForbiddenError`.
13. `'a member cannot update another member's expense'`.
14. `'a member cannot delete another member's expense'`.
15. `'a member cannot move their expense onto another member's trip'` — `updateExpense` with `tripId` of someone else.

Allowed owner transitions in this phase: `NOT_REQUESTED → PENDING`, `PENDING → NOT_REQUESTED`,
`REIMBURSED → RECEIVED`. `PENDING → REIMBURSED` only for an `admin` whose `organizationId` matches the trip
owner's. Anything else is refused. The full state machine comes in Phase 3.

### 0.7 Receipts (N4) — seam A

`receipts.test.ts` already mocks `src/lib/storage`. Slices:

1. `'a member cannot list other members' receipts'` — `memberA2` → `receipts()` contains none of `memberA1`'s.
2. `'a member cannot read another member's receipt'` — `receipt({ id })` → `null`.
3. `'a member cannot delete another member's receipt'` — `memberA2` → `deleteReceipt({ id, url })` → `ForbiddenError`; reading as `memberA1` still returns it.
4. `'deleting another member's receipt leaves the stored file alone'` — same call; the storage mock's `delete` was not called.
5. `'deleting my receipt removes the file the database points at, not the URL I send'` — `memberA1` → `deleteReceipt({ id, url: 'https://storage.googleapis.com/<bucket>/receipts/someone-elses.pdf' })` → storage `file()` was called with the path from the stored receipt.
6. `'an unsaved upload can only be discarded from the pending folder'` — `deleteReceipt({ id: 0, url: '…/receipts/abc.pdf' })` → storage not called; with `'…/receipts/pending/abc.pdf'` → called.
7. `'a member cannot attach a receipt to another member's expense'` — `createReceipt` / `updateReceipt`.

### 0.8 HTTP functions (N8) — manual, not under test

- Delete `api/src/functions/hello.ts`.
- Protect `api/src/functions/flightEmissions.ts` (used by `web/src/components/Expense/ExpenseForm/service.ts`):

```ts
import { authDecoder } from '@redwoodjs/auth-clerk-api'
import { useRequireAuth } from '@redwoodjs/graphql-server'

import { getCurrentUser, isAuthenticated } from 'src/lib/auth'

const flightEmissionsHandler = async (event, context) => {
  if (event.httpMethod !== 'OPTIONS' && !isAuthenticated()) {
    return { statusCode: 401, body: 'Unauthorized' }
  }
  // ...existing body...
}

export const handler = useRequireAuth({
  handlerFn: flightEmissionsHandler,
  getCurrentUser,
  authDecoder,
})
```

  In `service.ts` add the auth headers (`const token = await getToken()` from `useAuth()`, then
  `Authorization: Bearer ${token}` and `auth-provider: clerk`). Replace `Access-Control-Allow-Origin: *`
  with the site origin and stop logging request/response bodies.

Manual check: `curl -X POST <site>/.netlify/functions/flightEmissions -d '{}'` → `401`. Adding a flight
in the expense form still shows emissions.

### Changes made while implementing Phase 0

- **0.2:** `Query.user` does not require `superuser`: the profile page loads your own record through it.
  The service allows yourself, an admin of the same organization, or a superuser.
- **0.6:** `createTrip` / `updateTrip` also ignore `reimbursementStatus`, `approvedDate`, `transactionId`
  and (on update) `userId`, otherwise a member could approve their own trip. Status moves outside the
  allowed steps are refused.
- **0.7:** the pending-folder check uses the object path, not "URL contains", for both
  `deleteReceipt` and `finalizePendingReceipt`.
- **0.8:** `flightEmissions` requires an active role (as in §3), uses `clerkAuthDecoder`, and sends no CORS
  headers (the only caller is same-origin).
- **Still open:** receipt URLs sent in `createExpense` / `updateExpense` are stored as given. A user who
  knows another receipt's URL can attach it to their own expense, then delete it, which removes the file.
  Fix in Phase 2 (`receipts`).

### Phase 0 done when

- [x] Every slice above has a test that was seen failing first, and is now green. (Protecting tests,
      for behaviour that already worked, passed immediately. `updateReceipt` has no resolver in the
      service, so slice 0.7.7 covers `createReceipt` only.)
- [x] `yarn rw test api` is green: 140/140 (old generated tests fixed by signing in as the right user,
      not by loosening guards).
- [ ] Before deploy: the owner runs the SQL check in 0.4 against `main`.
- [ ] Manual: onboarding still works (create org → admin; join org → "waiting" message until approved).
- [ ] Manual: profile and Users pages still load for a member and an admin.
- [ ] Manual: 0.8 checks. `401` for an anonymous call is confirmed on a local API server; adding a
      flight in the expense form and the deployed site are not checked.

Known until Phase 3: the "New user" form (`/users/new`) fails, because `createUser` always uses the
caller's `clerkId`. The edit-user form silently ignores status and bank fields.

---

## 6. Phase 1 – Membership in the database (D1)

### 1.1 Schema changes (`api/db/schema.prisma`) — no tests (structure only)

```prisma
enum USER_ROLE {
  MEMBER
  ADMIN
}

enum USER_STATUS {
  PENDING   // asked to join, waiting for an admin
  ACTIVE
  INACTIVE  // deactivated by an admin
}

enum ReimbursementStatus {
  NOT_REQUESTED
  PENDING
  REJECTED
  REIMBURSED
  RECEIVED
}

model User {
  // ...existing fields...
  role        USER_ROLE?
  isSuperuser Boolean     @default(false)
  status      USER_STATUS @default(PENDING)
}

model Trip {
  // ...existing fields...
  rejectionReason String?   @db.Text
  reviewedById    Int?
  reviewedAt      DateTime?
}

model AuditLog {
  id             Int      @id @default(autoincrement())
  createdAt      DateTime @default(now())
  actorUserId    Int?
  organizationId Int?
  action         String   @db.VarChar(64)   // e.g. "user.approve", "trip.reject"
  targetType     String   @db.VarChar(32)   // "User", "Trip", "Organization"
  targetId       String   @db.VarChar(64)
  details        Json?

  @@index([organizationId, createdAt])
}
```

**Postgres enum gotcha:** a value added with `ALTER TYPE ... ADD VALUE` cannot be used in the same
transaction. So create **two** migrations:

1. `yarn rw prisma migrate dev --name auth_membership_enums` with only the enum additions
   (`PENDING`, `REJECTED`, new `USER_ROLE` enum) and the new nullable columns / `AuditLog` table.
2. `yarn rw prisma migrate dev --name auth_membership_defaults --create-only`, then edit the generated
   SQL to also contain the data fix, and apply it:

```sql
ALTER TABLE "User" ALTER COLUMN "status" SET DEFAULT 'PENDING';
-- Until now INACTIVE meant "waiting for approval"
UPDATE "User" SET "status" = 'PENDING' WHERE "status" = 'INACTIVE';
```

Run migrations only against the Neon `dev` branch (see `docs/database-workflow.md`). Update the
scenario in Step T: `pendingA` becomes `PENDING`, and fill in `role` / `isSuperuser`. Run the whole suite:
it must stay green (the code still reads roles from Clerk).

The same PR must also teach the code the new status, or pending users break the app: add `PENDING` to
the `USER_STATUS` SDL enum, make `createUser` write it, and check for it in `OnboardingPage`,
`OnboardingCell` and `Users.tsx`. `REJECTED` stays out of the SDL until Phase 3.

### 1.2 Backfill roles from Clerk — seam D

Script: `scripts/backfillRolesFromClerk.ts`, run with `yarn rw exec backfillRolesFromClerk`.
Test: `scripts/backfillRolesFromClerk.test.ts` with `@clerk/express` mocked so `clerkClient.users.getUser`
returns a chosen `publicMetadata` per Clerk id. Seam D tests may read the database to check results.

Slices:

1. `'a dry run changes nothing'` — Clerk says `memberA1` is `admin`; run with `dryRun: true` → `memberA1.role` unchanged.
2. `'a Clerk admin becomes an ADMIN'`.
3. `'a Clerk member becomes a MEMBER'`.
4. `'a Clerk superuser gets the superuser flag and keeps their organization role'` — roles `['member', 'superuser']` → `MEMBER` + `isSuperuser: true`.
5. `'roles given as a single string are understood'` — `roles: 'admin'`.
6. `'a user whose Clerk organization differs from the database is left alone and reported'` — returned summary lists them under `mismatched`; DB unchanged.
7. `'a user with no Clerk role keeps no role'`.
8. `'running the backfill twice gives the same result'`.

The script returns its summary (`{ updated, unchanged, mismatched, missingInDb }`) so tests can read it;
it also prints it.

### 1.3 Superuser bootstrap — seam D

Script: `scripts/makeSuperuser.ts`, run with `yarn rw exec makeSuperuser --email someone@example.com`.

Slices:

1. `'the named user becomes an active superuser'`.
2. `'an unknown email changes nothing and fails'` — throws; no user changed.
3. `'granting superuser is recorded in the audit log'` — one `AuditLog` row, `action: 'user.superuser.grant'`, `actorUserId: null`.

This is the **only** way to create a superuser (no GraphQL mutation can grant it). Document the command
in `CLAUDE.md` under Development Commands.

### 1.4 Dual-write during the transition — seam A

Until Phase 2 ships, onboarding and approval must also write the DB `role`/`status`, so users onboarded
between the two deploys are not lost. Slices (in `users.test.ts`):

1. `'the creator of a new organization is stored as ADMIN'` — after `updateUserRole` (0.3 slice 6), `user({ id })` as superuser returns `role: 'ADMIN'`.
2. `'joining as a member stores a MEMBER role request'` — `updateUserRole` with `member` → `role: 'MEMBER'`, `status: 'PENDING'`.
3. `'approving a pending user makes them active'` — `updateUserStatus` → `status: 'ACTIVE'`.

### Changes made while implementing Phase 1

- **1.2:** the script lists Clerk users (`getUserList`) instead of calling `getUser` per database row,
  otherwise it cannot report `missingInDb`. It never clears a role or superuser flag that the database
  already has, so re-running it after `makeSuperuser` is safe.
- `api/jest.config.js` also searches `scripts/`, so the seam D tests run with `yarn rw test api`.
- Run the backfill with the `CLERK_SECRET_KEY` of the same environment as `DATABASE_URL`: for `main`,
  the production Clerk key.

### Phase 1 done when

- [ ] Both migrations applied on `dev`; `yarn rw prisma migrate status` is clean.
- [x] All slices green; whole suite green (156/156).
- [ ] Backfill dry-run output reviewed with the project owner; real run done on `dev`.
- [ ] Deployed; backfill run against `main` by the project owner (dry-run first).

---

## 7. Phase 2 – Trusted context and authorization in every service

### 2.1 `getCurrentUser` reads membership from the database — seam B

First update `signInAs` in `authz.testHelpers.ts` to the new shape (code below). Then, in `auth.test.ts`:

1. `'roles come from the database, not Clerk'` — `memberA1` with token `metadata.roles: ['admin']` → `roles: ['member']`.
2. `'an admin gets the admin role'`.
3. `'a superuser gets the superuser role as well as their organization role'` → `['member', 'superuser']`.
4. `'a deactivated user has no roles'` — set a user to `INACTIVE` in the scenario.
5. `'the current user has exactly the documented fields'` — keys are `id, dbUserId, organizationId, role, isSuperuser, status, roles`.

Keep the Phase 0 seam B tests; update their expected shape where the type changed.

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

### 2.2 Directives — seam C and seam A

- **Seam C slice:** `'only onboarding fields allow signed-in users without membership'` — every field with
  `@requireSignedIn` is in `['Query.organizations', 'Query.myMembership', 'Mutation.onboardCreateOrganization', 'Mutation.requestToJoinOrganization', 'Mutation.cancelJoinRequest']`.
  Green: create `api/src/directives/requireSignedIn/requireSignedIn.ts` (copy `requireAuth.ts`; the
  validator only checks `isAuthenticated()`) and put it on `organizations` (the other fields arrive in 3.3).
- `@requireAuth` (no roles) now means **active member**: `requireAuth()` in `api/src/lib/auth.ts` throws
  `ForbiddenError('Your membership is not active')` when `context.currentUser.status !== 'ACTIVE'`. This is
  enforced by the directive, which seam A cannot see, so services also call `me()` (2.3). The seam A slices
  in 2.4 (`'a pending user …'`) prove it.

### 2.3 Authorization helpers (`api/src/lib/authz.ts`) — no direct tests

These helpers exist so every service applies the same rules. They are **not** a seam: they get covered
by the seam A tests in 2.4. Write each helper only when a 2.4 slice needs it.

```ts
import { ForbiddenError } from '@redwoodjs/graphql-server'
import { db } from 'src/lib/db'

const NOT_FOUND = 'Not found' // same message for "missing" and "not yours": do not leak which ids exist

export const me = () => {
  const u = context.currentUser
  if (!u?.dbUserId || u.status !== 'ACTIVE') throw new ForbiddenError('Your membership is not active')
  return u
}

export const isOrgAdmin = (organizationId: number) =>
  me().role === 'ADMIN' && me().organizationId === organizationId

/** Prisma `where` for records a user may READ: own, or whole org if admin. */
export const readableByMe = () => {
  const u = me()
  return u.role === 'ADMIN'
    ? { User: { organizationId: u.organizationId } }
    : { userId: u.dbUserId }
}

/** Prisma `where` for records a user may WRITE: always only their own. */
export const writableByMe = () => ({ userId: me().dbUserId })

export const assertTripReadable = async (tripId: number) => {
  const trip = await db.trip.findFirst({ where: { id: tripId, ...readableByMe() } })
  if (!trip) throw new ForbiddenError(NOT_FOUND)
  return trip
}

export const assertTripEditable = async (tripId: number) => {
  const trip = await db.trip.findFirst({ where: { id: tripId, ...writableByMe() } })
  if (!trip) throw new ForbiddenError(NOT_FOUND)
  if (!['NOT_REQUESTED', 'REJECTED'].includes(trip.reimbursementStatus)) {
    throw new ForbiddenError(`Cannot modify a trip that is ${trip.reimbursementStatus.toLowerCase()}`)
  }
  return trip
}

export const assertExpenseReadable = async (id: number) => { /* same pattern on db.expense */ }
export const assertExpenseEditable = async (id: number) => {
  /* findFirst({ where: { id, ...writableByMe() } }) then assertTripEditable(expense.tripId) */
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

`readableByMe()` uses the relation name as it appears in `schema.prisma` (`User` on `Trip` and `Expense`,
`user` on `WorkEntry`). Check the model before using it and adapt.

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

Phase 0 tests already cover some of these; do not duplicate them, just keep them green.

| Service | Resolver(s) | Rule (green) | Slices that must exist |
|---|---|---|---|
| `trips` | `trips`, `tripsByUser`, `topTripsByUser` | `writableByMe()` | 2, 3 |
| | `trip(id)` | `assertTripReadable` | 1, 2, 3, 4 (read) |
| | `createTrip` | `userId` from `me()`; `projectId` must be in `me().organizationId` | 3, 6, plus `'a member cannot create a trip on another organization's project'` |
| | `updateTrip`, `deleteTrip` | `assertTripEditable` | 1, 2, 4 (write refused), 5 |
| | `createShareLink`, `revokeShareLink` | owner only | 4 (`'an admin cannot share a member's trip'`) |
| | `updateReimbursementStatus` | **delete**, replaced in 3.1 | – |
| `expenses` | `expenses` | `writableByMe()` | 3 |
| | `expense(id)` | `assertExpenseReadable` | 1, 4 (read) |
| | `createExpense` | `assertTripEditable(input.tripId)`; `userId` from `me()` | 5, 6 |
| | `updateExpense`, `deleteExpense` | `assertExpenseEditable`; if `tripId` changes also `assertTripEditable(input.tripId)` | 1, 4 (write refused), 5 (incl. `REJECTED` editable, `RECEIVED` locked) |
| | remove `validateTripStatus` | replaced by `assertTripEditable` | – |
| `receipts` | `receipts`, `receipt` | `where: { Expense: readableByMe() }` | 1, 3, 4 (read) |
| | `createReceipt`, `updateReceipt`, `deleteReceipt` | `assertExpenseEditable(expenseId)`; never use the client URL | 4 (write refused), 5 |
| | `createUploadUrl` | `me()` | 3 |
| | `createExpense` / `updateExpense` receipt URL (open from Phase 0) | accept only a new upload under `receipts/pending/`, or the expense's current URL | `'a member cannot attach another receipt's file to their expense'` |
| `workEntries` | `workEntries`, `workEntriesByUser`, `workEntry(id)` | `readableByMe()` | 1, 2, 3, 4 (read) |
| | `create/update/deleteWorkEntry` | `writableByMe()`; `userId` from `me()` | 2, 4 (write refused), 6 |
| `projects` | `projects`, `project(id)`, `projectsByUser` | `organizationId: me().organizationId` | 1, 3 |
| | `create/update/deleteProject` | create: `organizationId` from `me()`; update/delete: `findFirst` in own org | 1, 6 |
| `customers` | all | `organizationId: me().organizationId` (use existing `ownOrg()` in `customer(id)`, `updateCustomer`, `deleteCustomer` too) | 1, 3, 6 |
| `rates` | all | org-scoped via `organizationId` or `customer.organizationId`; `ratesByCustomer` checks the customer is in own org | 1, 3 |
| `dashboard` | `dashboard` | `me()` | 3 |
| `organizations` | `organizations` | `@requireSignedIn`; resolves only `id`, `name`, `regnr`, `description` for non-superusers | `'a user without membership can list organizations'`, `'listing organizations does not reveal their members'` |
| | `organization(id)` | superuser, or `id === me().organizationId` | 1 |
| | `createOrganization` | superuser only (normal users use 3.3) | `'a member cannot create an organization directly'` |
| | `update/deleteOrganization` | superuser; `audit()` the delete | `'an admin cannot delete their organization'` |
| `sectors`, `expenseCategories` | writes | superuser (`me().isSuperuser`) | `'a member cannot change sectors'`, `'an admin cannot change expense categories'` |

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

Delete `Organization.suppliers` and `Expense.supplier` here (there is no `Supplier` model; the rest is removed in Phase 4).

### Phase 2 done when

- [ ] Every row in the 2.4 table has its listed slices, each seen red first.
- [ ] `grep -rn "where: { id }" api/src/services` reviewed: every remaining hit is on a non-user-owned
      model (sector, expense category) or inside a helper that already checked access.
- [ ] No service reads `userId` or `organizationId` from `input`.
- [ ] Whole suite green.

---

## 8. Phase 3 – Server-owned flows

### 3.1 Reimbursement review — seam A, then seam C

New SDL in `api/src/graphql/trips.sdl.ts`:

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

Add a seam C row for each `roles: ["admin"]` field (0.2 test table).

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

### 3.3 Onboarding — seam A, then seam C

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
5. `'an active member cannot ask to join another organization'`.
6. `'an active member cannot create another organization'`.
7. `'a deactivated user cannot ask to join again'`.
8. `'a user waiting to join can cancel and then join another organization'`.
9. `'if creating the organization fails, no user is created'` — duplicate `regnr` → error, and `myMembership` is still `null`.

Seam C: the `@requireSignedIn` allow-list test from 2.2 now covers the new fields; it goes red until you
add them to its list, which is the deliberate review moment.

Web changes (manual check):

- `NewOrganization.tsx`, `OnboardingCell.tsx`: replace `createOrganization` + `createUser` +
  `updateUserRole` with one call to the new mutation, then `await reauthenticate()` from `useAuth()`.
  Remove `user.reload()`.
- `OnboardingPage.tsx`: remove the `<pre>` blocks that print `userMetadata`. Use `myMembership` to show
  "waiting for approval" with "Cancel request" when `PENDING`.

### 3.4 User and membership management — seam A, then seam C

Replace the old user mutations in `api/src/graphql/users.sdl.ts`:

| Remove | Replace with | Who |
|---|---|---|
| `updateUserRole` | `setMemberRole(userId: Int!, role: USER_ROLE!)` | org admin (same org), superuser |
| `updateUserStatus` | `approveJoinRequest(userId: Int!, role: USER_ROLE!)` (PENDING → ACTIVE) | org admin, superuser |
| | `rejectJoinRequest(userId: Int!)` (deletes the PENDING row) | org admin, superuser |
| | `deactivateMember(userId: Int!)` / `reactivateMember(userId: Int!)` | org admin, superuser |
| `createUser` | removed (onboarding creates users) | |
| `updateUser` | `updateMyProfile(input: UpdateMyProfileInput!)` (name, addresses, coordinates only) | self |
| `deleteUser` | keep, superuser only | superuser |

Update the seam C tests (0.1 / 0.2) for the removed and added fields.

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

### 3.5 Public shared report returns a closed type — seam A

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

### Phase 3 done when

- [ ] All slices green, each seen red first; seam C lists updated deliberately.
- [ ] Manual: submit → reject → edit → resubmit → approve → confirm received, in the browser.
- [ ] Manual: new user creates an org; second user requests to join, waits, gets approved by the admin.

---

## 9. Phase 4 – Cleanup (after all behaviour is in place)

No new behaviour, so no new tests. The whole suite must stay green after each item.

- Delete `api/src/graphql/roles.sdl.ts` (the `Role` table was dropped).
- Delete `api/src/graphql/suppliers.sdl.ts`, `api/src/services/suppliers/` and every remaining `Supplier`
  reference: there is no `Supplier` model. Run `yarn rw type-check` after.
- Remove the code from `api/src/services/.keep`.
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

Each step is a separate deploy. Do not combine steps 2 and 4.

| Step | What | Who runs what |
|---|---|---|
| 0 | Step T (test harness). No deploy needed. | Dev |
| 1 | Phase 0 PR (emergency fixes). Run the pre-check in 0.4 first. | Dev: PR. Owner: SQL check on `main`, merge. |
| 2 | Phase 1 PR (migrations, scripts, dual-write). | Dev: PR. Netlify applies migrations on deploy. |
| 3 | Backfill on production. | Owner: `yarn rw exec backfillRolesFromClerk --dryRun` against `main`, review, then real run. Run `makeSuperuser` for the operator(s). |
| 4 | Phase 2 PR (DB-based `getCurrentUser`, helpers, service scoping). Re-run the backfill right before merging to catch users onboarded since step 3. | Dev: PR. Owner: backfill again, merge. |
| 5 | Phase 3 PRs (reimbursement review, onboarding, user management, shared report). Can be split. | Dev |
| 6 | Phase 4 cleanup, and the Clerk metadata removal one week after step 4. | Dev + owner (Clerk dashboard) |

Every PR description lists the slices it adds (test names). A reviewer checks that each behaviour change
in the diff has a matching test.

**Rollback:** every migration is additive, so rolling back code to the previous deploy is safe. Never
roll back a migration on `main`; ask the project owner (Neon point-in-time restore, see
`docs/database-workflow.md`).

---

## 11. Out of scope / follow-ups

- **Receipt files are public-read** in GCS (`docs/gcs-bucket-setup.md`). Anyone with a URL can open a
  receipt. Follow-up: make the bucket private and serve short-lived signed read URLs from an
  authorized resolver.
- **Self-approval:** an admin can approve their own reimbursement request. Allowed for now (small orgs
  may have one admin) and recorded in `AuditLog`. Revisit if needed.
- **Who may create/edit projects, customers and rates** inside an org: kept as today (any active member),
  only scoped to the org. Decide later whether to restrict writes to admins.
- **CI:** there is none (`docs/database-workflow.md`). The tests only protect the app if someone runs them.
  Adding a GitHub Actions workflow with `TEST_DATABASE_URL` pointing at the Neon `test` branch is
  strongly recommended, ideally before Phase 2.
- **Automated tests for HTTP functions and the web UI** (`flightEmissions`, onboarding pages, review page):
  not covered by the agreed seams. Agree a new seam first if wanted.
- Expiry for share links (e.g. a `shareTokenCreatedAt` column and a 30-day limit).
- Rate limiting on the GraphQL endpoint and on `sharedTripReport` (token guessing is not realistic with
  UUIDs, but cost-heavy resolvers like `submitFutureFlights` could be abused by a signed-in user).
