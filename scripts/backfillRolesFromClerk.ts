// Copies roles from Clerk publicMetadata into the User table.
// See docs/auth-hardening-plan.md §6 (1.2). Safe to run again.
//
//   yarn rw exec backfillRolesFromClerk --dryRun
//   yarn rw exec backfillRolesFromClerk
//
// CLERK_SECRET_KEY and DATABASE_URL must belong to the same environment.
import { clerkClient } from '@clerk/express'

import { db } from 'api/src/lib/db'

const allClerkUsers = async () => {
  const users = []
  const limit = 500 // Clerk's maximum page size
  for (let offset = 0; ; offset += limit) {
    const { data } = await clerkClient.users.getUserList({ limit, offset })
    users.push(...data)
    if (data.length < limit) return users
  }
}

export default async ({ args }: { args: { dryRun?: boolean } }) => {
  const summary = {
    updated: [] as string[],
    unchanged: [] as string[],
    mismatched: [] as string[],
    missingInDb: [] as string[],
  }

  for (const { id, publicMetadata } of await allClerkUsers()) {
    const roles = [publicMetadata.roles ?? []].flat()
    const user = await db.user.findUnique({ where: { clerkId: id } })
    if (!user) {
      if (roles.length) summary.missingInDb.push(id)
      continue
    }

    const { organizationId } = publicMetadata
    if (organizationId && Number(organizationId) !== user.organizationId) {
      summary.mismatched.push(user.email)
      continue
    }

    // Never clears a role or the superuser flag the database already has:
    // makeSuperuser and onboarding write them without Clerk knowing.
    const role = roles.includes('admin')
      ? 'ADMIN'
      : roles.includes('member')
        ? 'MEMBER'
        : user.role
    const isSuperuser = user.isSuperuser || roles.includes('superuser')

    if (role === user.role && isSuperuser === user.isSuperuser) {
      summary.unchanged.push(user.email)
      continue
    }

    summary.updated.push(user.email)
    if (!args.dryRun) {
      await db.user.update({
        where: { id: user.id },
        data: { role, isSuperuser },
      })
    }
  }

  console.log(args.dryRun ? 'DRY RUN, nothing changed' : 'Done', summary)
  return summary
}
