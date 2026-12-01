# Auth hardening plan

Step-by-step plan for making authentication and authorization in EcoExpense safe.
It is written so a developer who is new to the codebase can implement it in order.

- Background findings: `docs/auth-issues.md` (first scan) and section 2 below (second review).
- Database rules you must follow while doing this: `docs/database-workflow.md`.
- Work on the `development` branch. One PR per phase (Phase 0 may be split further).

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

This table is the spec. Every test in Phase 4 checks one cell of it.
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
| `sharedTripReport(token)` | ✓ (closed type, see Phase 3) | ✓ | ✓ | ✓ | ✓ |
| Projects, customers, rates: read | ✗ | ✗ | org | org | ✗ |
| Projects, customers, rates: create/update/delete | ✗ | ✗ | org (current behaviour, see §9) | org | ✗ |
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

## 4. Phase 0 – Emergency fixes (ship first, small PR)

Goal: close the holes that need no account or enable fraud, **without** changing the data model.
Roles still come from Clerk in this phase. Keep each change minimal.

### 0.1 Remove `@skipAuth` everywhere except `sharedTripReport`

Change to `@requireAuth` in:

- `api/src/graphql/expenses.sdl.ts`: `expenses`, `expense`, `createExpense`
- `api/src/graphql/receipts.sdl.ts`: `receipts`, `receipt`
- `api/src/graphql/trips.sdl.ts`: `createTrip`, `updateTrip`, `deleteTrip`
- `api/src/graphql/flight.sdl.ts`: `submitFutureFlights`
- `api/src/graphql/users.sdl.ts`: `updateUserRole`

Check: `grep -rn "@skipAuth" api/src/graphql` must print only `sharedTripReport`.

### 0.2 Add role guards in SDL

| Field | New directive |
|---|---|
| `users`, `user` | `@requireAuth(roles: ["superuser"])` |
| `usersByOrganization`, `updateUserStatus`, `deleteUser` | `@requireAuth(roles: ["admin", "superuser"])` |
| `updateOrganization`, `deleteOrganization` | `@requireAuth(roles: ["superuser"])` |
| `createSector`, `updateSector`, `deleteSector` | `@requireAuth(roles: ["superuser"])` |
| `createExpenseCategory`, `updateExpenseCategory`, `deleteExpenseCategory` | `@requireAuth(roles: ["superuser"])` |

Leave `createOrganization` as `@requireAuth` (onboarding needs it).

### 0.3 Lock down `updateUserRole` (F1)

Onboarding calls this from the browser, so we cannot make it superuser-only yet. Instead allow only
"set up **my own** account, once". In `api/src/services/users/users.ts`:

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
    // Only the creator of a brand-new organization (no other users) may become admin.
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

### 0.4 Make `INACTIVE` users powerless (N3)

In `api/src/lib/auth.ts` `getCurrentUser`, after loading `dbUser`, drop roles if the user is not active:

```ts
const metadata = decoded.metadata ?? {}
const active = dbUser?.status === 'ACTIVE'

return {
  id: clerkId,
  dbUserId: dbUser?.id ?? null,
  organizationId: dbUser?.organizationId ?? null, // from DB, not from Clerk
  status: dbUser?.status ?? null,
  roles: active ? metadata.roles ?? [] : [],
}
```

This also fixes N7 (no more spreading the token). Delete the commented-out block below it.

> **Before deploying 0.4**: check that every real admin/superuser has an `ACTIVE` row in the
> production `User` table, otherwise they lose access. Ask the project owner to run
> `select id, email, status from "User" where status <> 'ACTIVE';` against `main` and confirm
> the list contains only people who are genuinely waiting for approval.

The web onboarding page should show "Your request to join is waiting for an admin" when
`currentUser.status === 'INACTIVE'` (read it with `useAuth().currentUser`).

### 0.5 Fix user mutations (N1, N2, F2)

In `api/src/services/users/users.ts`:

- `createUser`: ignore client `clerkId` and `status`. Use `clerkId: context.currentUser.id`, `status: 'INACTIVE'`.
  (0.3 sets the org creator to `ACTIVE`.)
- `updateUser`: allow only `id === context.currentUser.dbUserId`. Strip `bankAccount`, `iban`, `swiftBic`,
  `internationalAccountName`, `internationalBankAddress`, `status`, `organizationId`, `clerkId` from `input`
  (bank details already have `updateMyBankAccount`). `web/src/components/Profile/Address/Address.tsx`
  only updates the caller's own address, so it keeps working.
- `updateUserStatus`: make `id` required (`Int!` in SDL). Load the target; refuse unless it is in the
  caller's `organizationId`, or the caller is `superuser`.
- `deleteUser`: same org check as `updateUserStatus`.
- `usersByOrganization`: refuse unless `organizationId === context.currentUser.organizationId` or superuser.

### 0.6 Ownership on trips and expenses (F4, N5, IDOR)

`trips.ts` already has `assertTripOwner`. Export it and use it:

| Resolver | Add |
|---|---|
| `updateTrip`, `deleteTrip`, `createShareLink`, `revokeShareLink` | `await assertTripOwner(id)` first |
| `createTrip` | force `userId: context.currentUser.dbUserId` (ignore input) |
| `trips` | return only the caller's trips (`where: { userId }`) |
| `updateReimbursementStatus` | owner may only do `NOT_REQUESTED` → `PENDING`, `PENDING` → `NOT_REQUESTED` and `REIMBURSED` → `RECEIVED` on their own trip; `PENDING` → `REIMBURSED` requires the `admin` role **and** the trip owner in the caller's org. Anything else is refused. Full state machine comes in Phase 3. |
| `expense(id)` | `findFirst({ where: { id, userId: dbUserId } })` |
| `createExpense` | `assertTripOwner(input.tripId)` before anything else |
| `updateExpense`, `deleteExpense` | load expense, refuse if `expense.userId !== dbUserId`; also `assertTripOwner(input.tripId)` if `tripId` is being changed |

### 0.7 Receipts (N4)

In `api/src/services/receipts/receipts.ts`:

- `receipts` → only receipts of the caller's expenses: `where: { Expense: { userId: dbUserId } }`.
- `receipt(id)` → same filter with `findFirst`.
- `deleteReceipt`: ignore the `url` argument when `id !== 0`. Load the receipt with its expense, check
  `Expense.userId === dbUserId`, then call `deleteReceiptObject(receipt.url)`. For `id === 0` (a file that
  was uploaded but never saved) only allow URLs that contain `receipts/pending/`.
- `createReceipt`, `updateReceipt`: check the target expense belongs to the caller.

### 0.8 Functions (N8)

- Delete `api/src/functions/hello.ts`.
- Protect `api/src/functions/flightEmissions.ts` (it is used by `web/src/components/Expense/ExpenseForm/service.ts`):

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

  In `service.ts` add the auth headers to the request (`const token = await getToken()` from `useAuth()`,
  then headers `Authorization: Bearer ${token}` and `auth-provider: clerk`). Also replace
  `Access-Control-Allow-Origin: *` with the site origin, and stop logging request/response bodies.

### Phase 0 done when

- [ ] `grep -rn "@skipAuth" api/src/graphql` shows only `sharedTripReport`.
- [ ] Manual check with the GraphQL playground (signed out): `expense`, `receipts`, `updateUserRole`, `createTrip` all return "not authenticated".
- [ ] Manual check signed in as a normal member: `updateUser` on another user's id fails; `updateUserStatus` fails; `deleteReceipt` with someone else's URL fails.
- [ ] Onboarding still works: create a new org (become admin) and request to join an org (stays on the onboarding page with the "waiting" message until approved).
- [ ] `yarn rw test api` passes (fix tests broken by the new guards using `mockCurrentUser`).

---

## 5. Phase 1 – Membership in the database (D1)

### 1.1 Schema changes (`api/db/schema.prisma`)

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

Run migrations only against the Neon `dev` branch (see `docs/database-workflow.md`).

### 1.2 Backfill roles from Clerk

Create `scripts/backfillRolesFromClerk.ts` (run with `yarn rw exec backfillRolesFromClerk`):

1. For every `User` with a `clerkId`, call `clerkClient.users.getUser(clerkId)`.
2. Read `publicMetadata.roles` (string or array) and `publicMetadata.organizationId`.
3. Set `role = ADMIN` if roles contain `admin`, else `MEMBER` if they contain `member`, else leave `null`.
   Set `isSuperuser = true` if roles contain `superuser`.
4. If Clerk `organizationId` differs from the DB `organizationId`, **do not change anything** for that
   user; print it so a human can decide.
5. Print a summary: updated / unchanged / mismatched / Clerk users without a DB row.
6. Support a `--dry-run` flag (`args.dryRun`) that only prints. Always dry-run first.

The script must be idempotent (safe to run twice).

### 1.3 Superuser bootstrap script

Create `scripts/makeSuperuser.ts`:

```bash
yarn rw exec makeSuperuser --email someone@example.com
```

It sets `isSuperuser = true` and `status = ACTIVE` for that user, and writes an `AuditLog` row with
`actorUserId = null`, `action = "user.superuser.grant"`. This is the **only** way to create a superuser
(no GraphQL mutation can grant it). Document the command in `CLAUDE.md` under Development Commands.

### 1.4 Dual-write during the transition

Until Phase 2 is deployed, the hotfixed `updateUserRole` (0.3) and `updateUserStatus` must write
the DB `role`/`status` **as well as** Clerk, so users onboarded between the two deploys are not lost.

### Phase 1 done when

- [ ] Both migrations applied on `dev`; `yarn rw prisma migrate status` is clean.
- [ ] Backfill dry-run output reviewed with the project owner; real run done on `dev`.
- [ ] Deployed; backfill run against `main` by the project owner (dry-run first).

---

## 6. Phase 2 – Trusted context and authorization helpers

### 2.1 `getCurrentUser` (`api/src/lib/auth.ts`)

Replace the whole function. It returns a **fixed shape** read from the DB; it never copies token claims.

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

The role strings stay `admin` / `member` / `superuser`, so `web/src/Routes.tsx` and `hasRole()` keep working.

### 2.2 Directives

- `@requireAuth` (no roles) now means **active member**: change `requireAuth()` in `api/src/lib/auth.ts`
  to also throw `ForbiddenError('Your membership is not active')` when `context.currentUser.status !== 'ACTIVE'`.
- New directive `@requireSignedIn` for the few fields a user without membership may call. Create
  `api/src/directives/requireSignedIn/requireSignedIn.ts` (copy `requireAuth.ts`, validator only checks
  `isAuthenticated()`). Use it **only** on: `organizations` (list for joining), `myMembership`,
  `onboardCreateOrganization`, `requestToJoinOrganization`, `cancelJoinRequest`.

### 2.3 Authorization helpers (`api/src/lib/authz.ts`)

All services must use these instead of writing their own checks. Keep them small and well tested.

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

Note: `readableByMe()` uses the relation name as it appears in `schema.prisma` (`User` on `Trip` and
`Expense`, `user` on `WorkEntry`). Check the model before using it and adapt.

### 2.4 Apply the helpers to every service

Go service by service. For each resolver, use the rule in the "Rule" column. Replace every
`findUnique({ where: { id } })` on user data with `findFirst({ where: { id, ...scope } })`.
Never trust `userId` or `organizationId` from `input`: always set them from `me()`.

| Service | Resolver(s) | Rule |
|---|---|---|
| `trips` | `trips`, `tripsByUser`, `topTripsByUser` | `writableByMe()` (a user's own list; admin review list is a separate query, see 3.2) |
| | `trip(id)` | `assertTripReadable` |
| | `createTrip` | set `userId` from `me()`; check `projectId` is in `me().organizationId` |
| | `updateTrip`, `deleteTrip` | `assertTripEditable` |
| | `createShareLink`, `revokeShareLink` | owner only (`writableByMe`) |
| | `updateReimbursementStatus` | **delete**, replaced by the mutations in 3.1 |
| `expenses` | `expenses` | `writableByMe()` |
| | `expense(id)` | `assertExpenseReadable` |
| | `createExpense` | `assertTripEditable(input.tripId)`; set `userId` from `me()` |
| | `updateExpense`, `deleteExpense` | `assertExpenseEditable`; if `input.tripId` changes also `assertTripEditable(input.tripId)` |
| | remove `validateTripStatus` | replaced by `assertTripEditable`, which now treats `REJECTED` as editable and `RECEIVED` as locked |
| `receipts` | `receipts`, `receipt` | `where: { Expense: readableByMe() }` |
| | `createReceipt`, `updateReceipt`, `deleteReceipt` | `assertExpenseEditable(expenseId)`; `deleteReceipt` never uses the client URL (see 0.7) |
| | `createUploadUrl` | `me()` (active members only) |
| `workEntries` | `workEntries`, `workEntriesByUser` | `readableByMe()` / `writableByMe()` |
| | `workEntry(id)` | `findFirst` with `readableByMe()` |
| | `create/update/deleteWorkEntry` | `writableByMe()`; set `userId` from `me()` |
| `projects` | `projects`, `project(id)`, `projectsByUser` | `where: { organizationId: me().organizationId }` |
| | `create/update/deleteProject` | create: set `organizationId` from `me()`; update/delete: `findFirst` in own org first |
| `customers` | all | `organizationId: me().organizationId` (already partly done via `ownOrg()`: also use it in `customer(id)`, `updateCustomer`, `deleteCustomer`) |
| `rates` | all | org-scoped through `organizationId` or `customer.organizationId`; `ratesByCustomer` must check the customer is in own org |
| `dashboard` | `dashboard` | replace the manual check with `me()` |
| `organizations` | `organizations` | `@requireSignedIn`; return only `id`, `name`, `regnr`, `description` for non-superusers (do not resolve `users`) |
| | `organization(id)` | superuser, or `id === me().organizationId` |
| | `createOrganization` | superuser only; normal users go through `onboardCreateOrganization` (3.3) |
| | `update/deleteOrganization` | superuser (done in 0.2); `audit()` the delete |
| `users` | see 3.4 | |
| `sectors`, `expenseCategories` | reads: `@requireAuth`; writes: superuser (done in 0.2) | |
| `flights` | `submitFutureFlights` | `@requireAuth` (done in 0.1) |

### 2.5 Close the graph (relation resolvers)

Authorizing the top-level query is not enough: GraphQL lets a client walk from one object to another.
Fix the edges that cross from one user to another:

| Type.field | Rule |
|---|---|
| `Project.trips`, `Project.expenses` | filter with `readableByMe()` (members see only their own) |
| `Organization.users` | only org admin of that org or superuser; otherwise return `[]` |
| `User.trips`, `User.expenses` | only if `root.id === me().dbUserId` or `isOrgAdmin(root.organizationId)`; otherwise `[]` |
| `User.iban`, `bankAccount`, `swiftBic`, `internationalAccountName`, `internationalBankAddress`, `homeAddress`, `homeLatitude`, `homeLongitude` | only self or `isOrgAdmin(root.organizationId)`; otherwise `null` |
| `Organization.suppliers`, `Expense.supplier` | delete (no `Supplier` model, see 4.3) |

Field-level guard example in `api/src/services/users/users.ts`:

```ts
const canSeePrivate = (root) =>
  root.id === context.currentUser?.dbUserId || isOrgAdmin(root.organizationId)

export const User: UserRelationResolvers = {
  iban: (_args, { root }) => (canSeePrivate(root) ? root.iban : null),
  // ...same for the other private fields...
  trips: (_args, { root }) =>
    canSeePrivate(root) ? db.user.findUnique({ where: { id: root.id } }).Trip() : [],
}
```

### Phase 2 done when

- [ ] No service file contains `findUnique({ where: { id } })` on `trip`, `expense`, `receipt`, `workEntry`,
      `project`, `customer`, `rate` or `user` without a scope (`grep -rn "where: { id }" api/src/services`
      and review each hit).
- [ ] No service reads `userId` or `organizationId` from `input`.
- [ ] Phase 4 tests for these services pass.

---

## 7. Phase 3 – Server-owned flows

### 3.1 Reimbursement review

New SDL in `api/src/graphql/trips.sdl.ts`:

```graphql
type Mutation {
  submitTripForReimbursement(id: Int!): Trip! @requireAuth            # owner: NOT_REQUESTED|REJECTED -> PENDING
  withdrawReimbursementRequest(id: Int!): Trip! @requireAuth          # owner: PENDING -> NOT_REQUESTED
  approveReimbursement(id: Int!, transactionId: String): Trip! @requireAuth(roles: ["admin"])  # PENDING -> REIMBURSED
  rejectReimbursement(id: Int!, reason: String!): Trip! @requireAuth(roles: ["admin"])          # PENDING -> REJECTED
  confirmReimbursementReceived(id: Int!): Trip! @requireAuth          # owner: REIMBURSED -> RECEIVED
}

type Query {
  tripsForReview(status: ReimbursementStatus): [Trip!]! @requireAuth(roles: ["admin"])  # own org only
}
```

Implement the state machine from §3 in one place:

```ts
const TRANSITIONS = {
  submit:   { from: ['NOT_REQUESTED', 'REJECTED'], to: 'PENDING',       who: 'owner' },
  withdraw: { from: ['PENDING'],                   to: 'NOT_REQUESTED', who: 'owner' },
  approve:  { from: ['PENDING'],                   to: 'REIMBURSED',    who: 'admin' },
  reject:   { from: ['PENDING'],                   to: 'REJECTED',      who: 'admin' },
  confirm:  { from: ['REIMBURSED'],                to: 'RECEIVED',      who: 'owner' },
} as const
```

Rules:

- "owner" = `trip.userId === me().dbUserId`. "admin" = `isOrgAdmin(tripOwner.organizationId)`.
- Use a conditional update so two clicks cannot both succeed:
  `db.trip.updateMany({ where: { id, reimbursementStatus: { in: from } }, data })`; if `count === 0` throw.
- `approve` sets `approvedDate`, `reviewedById`, `reviewedAt`, `transactionId`, and clears `shareToken`.
- `reject` requires a non-empty `reason`, stores it in `rejectionReason`, sets `reviewedById`, `reviewedAt`.
- `submit` clears `rejectionReason`.
- Call `audit('trip.approve' | 'trip.reject' | ..., 'Trip', id)` for every transition.
- Add `rejectionReason`, `reviewedAt` to the `Trip` GraphQL type.

Web changes:

- `ExpenseTable.tsx`, `ExpenseDetails.tsx`: replace `updateReimbursementStatus` calls with
  `submitTripForReimbursement` / `withdrawReimbursementRequest`.
- `ExpenseActions.tsx`, `Expense.tsx`, `ExpenseTable.tsx`: "can edit" becomes
  `['NOT_REQUESTED', 'REJECTED'].includes(status)` (today `RECEIVED` is wrongly editable).
- Show `rejectionReason` on the trip page when status is `REJECTED`, with a "Resubmit" button.
- New admin page "Reimbursement requests" (route inside the `roles={['admin']}` set) using
  `tripsForReview`, opening the existing trip report view read-only (hide edit/delete buttons when
  `trip.userId !== currentUser.dbUserId`), with Approve / Reject (reason dialog) buttons.

### 3.2 Admin read-only view of a member's trip

`trip(id)` already allows admins via `assertTripReadable`. On the web, hide every edit/delete control
when the viewer is not the owner. The API refuses the edits anyway; the UI change is for usability.

### 3.3 Onboarding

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

Service rules (`api/src/services/onboarding/onboarding.ts`):

- All three refuse if the caller already has a `User` row with `status` `ACTIVE` or `INACTIVE`.
  A `PENDING` user may cancel and then create/join again.
- Identity comes from the token only: `clerkId = context.currentUser.id`. Load `email`, `username`,
  `firstName`, `lastName` with `clerkClient.users.getUser(clerkId)`, never from the client.
- `onboardCreateOrganization`: in **one** `db.$transaction`, create the organization and the user
  (`role: ADMIN`, `status: ACTIVE`). Audit `org.create`.
- `requestToJoinOrganization`: create the user with `role: null`, `status: PENDING`. Audit `user.join_request`.
- `cancelJoinRequest`: delete the caller's `PENDING` user row.

Web changes:

- `web/src/components/Organization/NewOrganization/NewOrganization.tsx` and
  `web/src/components/OnboardingCell/OnboardingCell.tsx`: replace the `createOrganization` + `createUser`
  + `updateUserRole` sequence with one call to the new mutation, then `await reauthenticate()` (from
  `useAuth()`) so `currentUser.roles` refreshes. Remove `user.reload()`.
- `web/src/pages/OnboardingPage/OnboardingPage.tsx`: remove the `<pre>` blocks that print `userMetadata`.
  Use `myMembership` to show "waiting for approval" with a "Cancel request" button when `PENDING`.

### 3.4 User and membership management

Replace the old user mutations in `api/src/graphql/users.sdl.ts`:

| Remove | Replace with | Who |
|---|---|---|
| `updateUserRole` | `setMemberRole(userId: Int!, role: USER_ROLE!)` | org admin (same org), superuser |
| `updateUserStatus` | `approveJoinRequest(userId: Int!, role: USER_ROLE!)` (PENDING → ACTIVE) | org admin, superuser |
| | `rejectJoinRequest(userId: Int!)` (deletes the PENDING row) | org admin, superuser |
| | `deactivateMember(userId: Int!)` / `reactivateMember(userId: Int!)` | org admin, superuser |
| `createUser` | (removed; onboarding creates users) | |
| `updateUser` | `updateMyProfile(input: UpdateMyProfileInput!)` (name, addresses, coordinates only) | self |
| `deleteUser` | keep, superuser only | superuser |

Rules for all of them:

- Use `assertSameOrgUser(userId)`.
- An admin cannot change their own role or deactivate themselves (prevents an org with no admin).
- Refuse to demote or deactivate the **last** active admin of an organization.
- `isSuperuser` can only be changed by `scripts/makeSuperuser.ts`, never via GraphQL.
- Every one of them writes an `audit()` row.

Web: update `web/src/components/User/Users/Users.tsx`, `UserManagement.tsx`, `User.tsx`,
`EditUserCell.tsx`, and `web/src/components/Profile/Address/Address.tsx` (→ `updateMyProfile`).

### 3.5 Public shared report (closed type)

`sharedTripReport` must not return a `Trip`, because a `Trip` links to the rest of the graph.
Create a dedicated type with exactly the fields `web/src/components/SharedTripReportCell/SharedTripReportCell.tsx`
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

The service builds this object by hand from one Prisma query with `select`. Update the web cell to the
new field names. Keep the current lifetime of the link (it works until `REIMBURSED` clears the token or the
owner revokes it).

---

## 8. Phase 4 – Tests and cleanup

### 4.1 Scenario for authorization tests

Create `api/src/lib/authz.scenarios.ts` with two organizations and one user per role:

| Key | Org | role | status | isSuperuser |
|---|---|---|---|---|
| `adminA` | A | ADMIN | ACTIVE | false |
| `memberA1` | A | MEMBER | ACTIVE | false |
| `memberA2` | A | MEMBER | ACTIVE | false |
| `pendingA` | A | null | PENDING | false |
| `adminB` | B | ADMIN | ACTIVE | false |
| `memberB` | B | MEMBER | ACTIVE | false |
| `superuser` | B | MEMBER | ACTIVE | true |

Give `memberA1` one trip in `NOT_REQUESTED` with one expense and receipt, and one trip in `PENDING`.
Import this scenario in each service's test file. Helper:

```ts
export const as = (u) =>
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

### 4.2 Tests to write

For **every** resolver touched in Phases 0–3, at least:

1. the allowed caller succeeds,
2. a caller from the other organization gets `ForbiddenError`,
3. a member trying another member's record in the same org gets `ForbiddenError`,
4. a `PENDING` user gets `ForbiddenError`.

Plus these specific tests:

- Admin can read `memberA1`'s trip and expense; admin `updateExpense` / `deleteExpense` / `updateTrip` on it fails.
- Owner cannot edit an expense on a `PENDING`, `REIMBURSED` or `RECEIVED` trip; can edit on `REJECTED`.
- Every illegal state transition fails (e.g. member `approveReimbursement`, admin approving a `NOT_REQUESTED` trip, `adminB` approving an org A trip).
- `rejectReimbursement` with an empty reason fails.
- `deleteReceipt` with another user's receipt fails and does **not** call storage (mock `deleteReceiptObject`).
- `setMemberRole`: admin cannot demote themselves; last admin cannot be demoted; `adminB` cannot change `memberA1`.
- `requestToJoinOrganization` by an `ACTIVE` user fails.
- `getCurrentUser` unit tests: unknown Clerk id → `roles: []`; `PENDING` → `roles: []`; superuser → includes `superuser`; extra claims in the token never appear in the result.
- Relation guards: as `memberA2`, querying `memberA1`'s `iban` through `Organization.users` or `Project.trips` returns `null` / `[]`.

### 4.3 Guard test: no new public fields

`api/src/graphql/authCoverage.test.ts`:

```ts
import fs from 'fs'
import path from 'path'

const ALLOWED_PUBLIC = ['Query.sharedTripReport']

test('only allow-listed fields use @skipAuth', () => {
  const dir = path.join(__dirname)
  const publicFields: string[] = []
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sdl.ts'))) {
    const { schema } = require(path.join(dir, file))
    for (const def of schema.definitions) {
      if (def.kind !== 'ObjectTypeDefinition' && def.kind !== 'ObjectTypeExtension') continue
      for (const field of def.fields ?? []) {
        if (field.directives?.some((d) => d.name.value === 'skipAuth')) {
          publicFields.push(`${def.name.value}.${field.name.value}`)
        }
      }
    }
  }
  expect(publicFields.sort()).toEqual(ALLOWED_PUBLIC)
})
```

If this test fails, someone added a public field. Adding it to the list must be a deliberate, reviewed change.

### 4.4 Cleanup

- Delete `api/src/graphql/roles.sdl.ts` (the `Role` table was dropped).
- Delete `api/src/graphql/suppliers.sdl.ts`, `api/src/services/suppliers/` and every `Supplier` reference
  (`Organization.suppliers`, `Expense.supplier`): there is no `Supplier` model. Run `yarn rw type-check` after.
- Delete `api/src/services/.keep`'s code (keep an empty `.keep` if the folder needs it, it doesn't).
- Remove `console.log` of `currentUser` in `api/src/services/projects/projects.ts`.
- Set `loggerConfig.options.data` to `false` in `api/src/functions/graphql.ts` so mutation inputs (bank details) are not logged in production.
- After Phase 2 has been live for a week: in the Clerk dashboard remove the `metadata` claim from the
  session token template, and clear `roles`/`organizationId` from every user's `publicMetadata`
  (one-off script, dry-run first). The app no longer reads them.
- Update `CLAUDE.md` "Accessing authentication" to point at `src/lib/authz.ts` and this document.
- Record decision D1 as an ADR in `docs/adr/0001-membership-in-database.md`.

---

## 9. Rollout order

Each step is a separate deploy. Do not combine steps 2 and 4.

| Step | What | Who runs what |
|---|---|---|
| 1 | Phase 0 PR (emergency fixes). Run the pre-check in 0.4 first. | Dev: PR. Owner: SQL check on `main`, merge. |
| 2 | Phase 1 PR (migrations, scripts, dual-write). | Dev: PR. Netlify applies migrations on deploy. |
| 3 | Backfill on production. | Owner: `yarn rw exec backfillRolesFromClerk --dryRun` against `main`, review, then real run. Run `makeSuperuser` for the operator(s). |
| 4 | Phase 2 PR (DB-based `getCurrentUser`, helpers, service scoping). Re-run the backfill right before merging to catch users onboarded since step 3. | Dev: PR. Owner: backfill again, merge. |
| 5 | Phase 3 PRs (reimbursement review, onboarding, user management, shared report). Can be split into several PRs. | Dev |
| 6 | Phase 4 cleanup, and the Clerk metadata removal one week after step 4. | Dev + owner (Clerk dashboard) |

**Rollback:** every migration is additive, so rolling back code to the previous deploy is safe. Never
roll back a migration on `main`; ask the project owner (Neon point-in-time restore, see
`docs/database-workflow.md`).

---

## 10. Out of scope / follow-ups

- **Receipt files are public-read** in GCS (`docs/gcs-bucket-setup.md`). Anyone with a URL can open a
  receipt. Follow-up: make the bucket private and serve short-lived signed read URLs from an
  authorized resolver.
- **Self-approval:** an admin can approve their own reimbursement request. Allowed for now (small orgs
  may have one admin) and recorded in `AuditLog`. Revisit if needed.
- **Who may create/edit projects, customers and rates** inside an org: kept as today (any active member),
  only scoped to the org. Decide later whether to restrict writes to admins.
- **CI:** there is none (`docs/database-workflow.md`). The tests in Phase 4 only protect the app if
  someone runs them. Adding a GitHub Actions workflow with `TEST_DATABASE_URL` pointing at the Neon
  `test` branch is recommended.
- Expiry for share links (e.g. a `shareTokenCreatedAt` column and a 30-day limit).
- Rate limiting on the GraphQL endpoint and on `sharedTripReport` (token guessing is not realistic with
  UUIDs, but cost-heavy resolvers like `submitFutureFlights` could be abused by a signed-in user).
