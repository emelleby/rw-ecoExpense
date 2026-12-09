import { Loader2 } from 'lucide-react'
import type { EditUserById } from 'types/graphql'

import { Form, Label, SelectField, Submit } from '@redwoodjs/forms'

import type { MemberRole } from 'src/hooks/useMembershipActions'

type FormUser = NonNullable<EditUserById['user']>

interface UserFormProps {
  user: FormUser
  onSave: (role: MemberRole) => void
  loading: boolean
  /** Why the role cannot be changed (e.g. own account); hides the form */
  disabledReason?: string
}

/**
 * Role editor for a member of the active organization. Profile fields are
 * read-only: users edit their own profile (updateMyProfile).
 */
const UserForm = ({ user, onSave, loading, disabledReason }: UserFormProps) => {
  const readOnlyFields: [string, string | null | undefined][] = [
    ['Username', user.username],
    ['Email', user.email],
    ['First name', user.firstName],
    ['Last name', user.lastName],
    ['Status', user.status],
  ]

  return (
    <div className="rw-form-wrapper">
      <dl className="mb-4 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        {readOnlyFields.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="font-semibold">{label}</dt>
            <dd>{value || '-'}</dd>
          </div>
        ))}
      </dl>

      {disabledReason ? (
        <p className="text-sm text-muted-foreground">{disabledReason}</p>
      ) : (
        <Form<{ role: MemberRole }> onSubmit={(data) => onSave(data.role)}>
          <Label name="role" className="rw-label">
            Role
          </Label>
          <SelectField
            name="role"
            defaultValue={user.role ?? 'MEMBER'}
            className="rw-input"
          >
            <option value="MEMBER">Member</option>
            <option value="ADMIN">Admin</option>
          </SelectField>

          <div className="rw-button-group">
            <Submit disabled={loading} className="rw-button rw-button-blue">
              {loading ? (
                <div className="flex items-center justify-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Saving...</span>
                </div>
              ) : (
                'Save'
              )}
            </Submit>
          </div>
        </Form>
      )}
    </div>
  )
}

export default UserForm
