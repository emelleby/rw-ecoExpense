[Auth hardening plan](docs/auth-hardening-plan.md) (section 7, PR 2C: steps 2.3 and 2.4)

## Why the change

Most services looked records up by `id` with no owner or organization check, so any signed-in user could read or change other users' and other organizations' data; after this PR every service applies the access matrix on the server.

## Special things to note

- Two error changes are visible in the UI: someone else's trip or expense now shows "Not found" instead of an empty result, and changing an expense on a submitted trip now shows "Cannot modify a trip that is pending".
- A work entry gets its organization from its rate, not its project or customer as the plan said: new entries only carry a rate, so the plan's rule would hide an entry from its own owner.
- Out of scope, left for later PRs: relation resolvers such as `Project.trips` and `User.iban` (2D), `suppliers` (Phase 4), and `updateReimbursementStatus` (3.1, kept unchanged because the web still uses it).

## Change outline

Every rule lives in one new module, `api/src/lib/authz.ts`. Services call it instead of writing their own checks:

```ts
me()                     // active member, or ForbiddenError('Your membership is not active')
requireSuperuser()
readableByMe(model)      // Prisma where: own rows, or the whole active organization for an admin
writableByMe(model)      // Prisma where: always only own rows
assertTripReadable(id) / assertTripEditable(id)        // editable = own + NOT_REQUESTED or REJECTED
assertExpenseReadable(id) / assertExpenseEditable(id)
assertProjectInMyOrg(id) / assertCustomerInMyOrg(id) / assertRateInMyOrg(id) / ratesInMyOrg()
audit(action, targetType, targetId, details?)
```

A record's organization comes from the record itself (its project or rate), never from the owner's `User` row. That way the rules keep working once a user can be in several organizations:

```text
trip       → Project.organizationId
expense    → Trip.Project.organizationId
workEntry  → rate (organization, customer or user of the rate)
```

The same pattern repeats in each service:

```diff
 export const updateExpense = async ({ id, input }) => {
-  await validateTripStatus(...)
-  return db.expense.update({ where: { id }, data: input })
+  await assertExpenseEditable(id)                 // own, trip not locked, same organization
+  if (input.tripId) await assertTripEditable(input.tripId)
+  if (input.projectId) await assertProjectInMyOrg(input.projectId)
+  // receipt URL: only a fresh upload under receipts/pending/, or the file the expense already has
+  return db.expense.update({ where: { id }, data: { ...input, userId: undefined } })
 }
```

What each service now enforces:

```text
trips, expenses, receipts   member: own only · admin: reads org, never writes · locked once submitted
workEntries                 same as above
projects, customers, rates  active organization only; input cannot pick the organization
dashboard                   active member only
organizations               list: any signed-in user · Organization.users: admins of that org, superusers
                            organization(id): own org or superuser · create/update/delete: superuser (delete audited)
sectors, expenseCategories  writes: superuser only
receipts.sdl                updateReceipt removed (no resolver, unused)
```

Tests: every new rule has a test written first in `describe('access', …)` (seam A). The old tests now use the shared `authz` scenario, and the full API suite passes 254/254.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
