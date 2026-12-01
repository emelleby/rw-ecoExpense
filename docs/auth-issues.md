# Authentication & Authorization Issues

Review of how authentication and role-based authorization are implemented in EcoExpense, and the problems found.

## 1. How auth works (summary)

- **Identity provider:** Clerk. The web app wraps the app in `ClerkProvider` (`web/src/auth.tsx`) and exposes Redwood's `useAuth`.
- **API context:** `getCurrentUser` in `api/src/lib/auth.ts` returns the Clerk user ID (`id`), the DB user ID (`dbUserId`, looked up via `User.clerkId`), and the Clerk token's `metadata` (where `roles` lives).
- **Enforcement:** The `@requireAuth(roles: [...])` directive (`api/src/directives/requireAuth`) calls `requireAuth()` in `api/src/lib/auth.ts`. `@skipAuth` opts a field out.
- **Role storage:** Roles are plain strings in Clerk `publicMetadata.roles`. The former `Role` table was dropped (`api/db/migrations/20241125151307_drop_role`).
- **Role assignment:** `updateUserRole` in `api/src/services/users/users.ts` writes `publicMetadata` through `clerkClient`.

Roles in use: `admin`, `member`, `superuser`. A signed-in user with no role is sent to onboarding.

## 2. Findings

Severity: **Critical** = unauthenticated privilege escalation; **High** = authenticated users can perform privileged actions; **Medium** = public exposure or missing hardening.

### F1 — Critical: `updateUserRole` is unauthenticated and can grant `superuser`

- **Where:** `api/src/graphql/users.sdl.ts:95-96` (`@skipAuth`); `api/src/services/users/users.ts:39-57`.
- **Problem:** The mutation takes an arbitrary Clerk user ID, `role`, and `organizationId`, and writes them to that user's Clerk `publicMetadata`. There is no check on the caller at all.
- **Impact:** Anyone who can reach the GraphQL endpoint can set any user's role to `superuser` (or `admin`) and move them into any organization. Because `roles` is read from the Clerk token on every request, this takes effect immediately.
- **Suggested fix:** Replace `@skipAuth` with `@requireAuth(roles: ["superuser"])`. Inside the service, validate `role` against an allowlist (`admin`, `member`, `superuser`), and require that the caller and target belong to the same organization unless the caller is `superuser`.

### F2 — High: `updateUserStatus` can activate any user

- **Where:** `api/src/graphql/users.sdl.ts:94` (`@requireAuth`, no role); `api/src/services/users/users.ts:28-36`.
- **Problem:** The mutation takes an optional `id` and sets that user's `status` to `ACTIVE`. It ignores `id` ownership, so any signed-in user can activate any account. The `id` argument is also optional, and the service never uses the caller's identity when it is omitted.
- **Suggested fix:** Require a role (`admin`/`superuser`) and scope the update to the caller's organization. Remove or require `id`.

### F3 — High: Admin-only operations are guarded only by "signed in"

The UI hides these pages behind `superuser`/`admin` (`web/src/Routes.tsx`, `web/src/layouts/AppSidebar.tsx`), but the API does not enforce those roles. Any signed-in user can call them directly:

| Mutation / query | Location | Current guard |
|---|---|---|
| `deleteOrganization` | `api/src/graphql/organizations.sdl.ts:36` | `@requireAuth` |
| `createOrganization` / `updateOrganization` | `organizations.sdl.ts:31-35` | `@requireAuth` |
| `createSector`, `updateSector`, `deleteSector` | `api/src/graphql/sectors.sdl.ts:28-30` | `@requireAuth` |
| `deleteUser` | `api/src/graphql/users.sdl.ts:92` | `@requireAuth` |
| `users`, `user`, `usersByOrganization` (listing all users) | `users.sdl.ts:34-36` | `@requireAuth` |

Only `tasks` enforces a role (`api/src/graphql/tasks.sdl.ts:16`, `@requireAuth(roles: ["superuser"])`).

- **Suggested fix:** Add `roles: ["superuser"]` (or `["admin","superuser"]` where appropriate) to these fields. Also scope list/read queries to the caller's organization in the service layer, since `@requireAuth` only checks login, not tenancy.

### F4 — High: Mutations with `@skipAuth` (unverified service bodies)

These fields skip the directive entirely. I checked the SDL only; the service implementations still need review to confirm they don't rely on `context.currentUser`:

- `createExpense` — `api/src/graphql/expenses.sdl.ts:103`
- `createTrip`, `updateTrip`, `deleteTrip` — `api/src/graphql/trips.sdl.ts:65-67`
- `submitFutureFlights` — `api/src/graphql/flight.sdl.ts:45` (calls an external emissions API, so it can also incur cost for unauthenticated callers)

If `updateTrip` or `deleteTrip` accept any trip ID with no ownership check, anyone can modify or delete other users' trips.

- **Suggested fix:** Remove `@skipAuth` unless the operation is intentionally public. For each one, check that the service verifies the caller owns the record.

### F5 — Medium: Public read access to expenses and receipts

- `expenses`, `expense(id)` — `api/src/graphql/expenses.sdl.ts:48-49` (`@skipAuth`)
- `receipts`, `receipt(id)` — `api/src/graphql/receipts.sdl.ts:14-15` (`@skipAuth`)

These expose expense data and receipt records to anyone, and receipts can point to stored files. Unless intentional, switch to `@requireAuth` and scope to the owner's organization.

### F6 — Medium: Role checks are client-side only

`hasRole` in the web app (`useAuth().hasRole`) only controls what is rendered. Route guards via `PrivateSet roles=...` are also client-side. Any authorization that matters must be enforced by the API (see F1–F4).

### F7 — Medium: Token claims are trusted as-is

`getCurrentUser` spreads `decoded.metadata` and the rest of the decoded token into the context. Roles and `organizationId` therefore come from Clerk metadata, which is only as trustworthy as F1 is fixed. Do not add more fields from the token without reviewing them. The commented-out code in `api/src/lib/auth.ts` (lines 46-63) should be removed so nobody re-enables an unsafe variant by accident.

### F8 — Low: Bootstrap and operations

- No code assigns the first `superuser`. This must be done in the Clerk dashboard, which is undocumented.
- `updateUserRole` writes roles to Clerk without an audit log.
- There are no tests for authorization. `requireAuth.test.ts` is the Redwood stub and does not check roles.

## 3. Recommended order of work

1. **F1** — Lock down `updateUserRole`. This can be exploited today without an account.
2. **F2** — Restrict `updateUserStatus`.
3. **F3** — Add role guards to admin fields, and scope list queries by organization.
4. **F4 / F5** — Review each `@skipAuth` service body and remove the directive where it is not intended to be public.
5. Add authorization tests for each privileged mutation.

## 4. Scope and method

- Reviewed: `api/src/lib/auth.ts`, `api/src/directives/*`, `api/src/graphql/*.sdl.ts`, `api/src/services/users/users.ts`, `api/db/schema.prisma`, `web/src/auth.tsx`, `web/src/Routes.tsx`, `web/src/layouts/AppSidebar.tsx`.
- Not yet reviewed: the bodies of most services (except `users.ts`), and any live testing against a running instance. Findings F1 and F2 are read from code and have not been reproduced.
