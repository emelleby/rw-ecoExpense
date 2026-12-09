# 1. Membership and roles live in our database, not in Clerk

- Status: accepted
- Date: 2026-12-08 (recorded 2026-12-09, Phase 4 of `docs/auth-hardening-plan.md`)

## Context

Until Phase 2 of the auth hardening plan, a user's role and organization came from Clerk `publicMetadata`,
copied into the session token. The app trusted those claims for authorization. They could drift from the
database, had to be written in two places on every onboarding step, and anything that could change
`publicMetadata` could change what a user was allowed to do.

When we added several organizations per user (Phase M), Clerk Organizations was the obvious alternative.
It does not fit our flow: users ask to join through verified email domains only, admins approve only in
Clerk's `<OrganizationSwitcher />`, and our users have Gmail-type addresses. It would also put memberships
back in Clerk, needing webhook sync, and the move to a Clerk production instance would have to relink
organization ids.

## Decision

The database is the source of truth for a user's organizations, roles and status. Clerk is used only for
identity (who is signed in).

- A user has one `Membership` row per organization (`organizationId`, `role`, `status`).
- `User.activeOrganizationId` picks the organization a request acts in; the user switches it.
- `User.isSuperuser` is a platform-operator flag, set only by `scripts/makeSuperuser.ts`.
- `getCurrentUser` (`api/src/lib/auth.ts`) builds `context.currentUser` from these rows. Nothing in Clerk
  `publicMetadata` or the session token is read for authorization.
- Every service checks access itself through `api/src/lib/authz.ts`.

## Consequences

- Role changes, approvals and deactivations take effect on the next request, with no Clerk call.
- Onboarding, approval and membership changes are plain database writes, recorded in `AuditLog`.
- The Clerk `metadata` session claim and the old `publicMetadata` keys are unused and can be removed.
- Moving to a Clerk production instance only needs `User.clerkId` relinked; memberships are unaffected.
- Email invitations, if wanted, are ours to build (Clerk's invitation flow is not used).
