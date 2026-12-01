// Test helper for the authorization tests (docs/auth-hardening-plan.md, step T).
// Used together with `authz.scenarios.ts`.

import type { AuthzScenario } from './authz.scenarios'

type ScenarioUser = AuthzScenario['users'][keyof AuthzScenario['users']]

// Phase 0 shape. Update it in Phase 2 (2.1) to match the new CurrentUser type.
// Roles only count for active users, matching the Phase 0 rule in 0.4.
export const signInAs = (u: ScenarioUser, clerkRoles: string[] = []) =>
  mockCurrentUser({
    id: u.clerkId,
    dbUserId: u.id,
    organizationId: u.organizationId,
    status: u.status,
    roles: u.status === 'ACTIVE' ? clerkRoles : [],
  })
