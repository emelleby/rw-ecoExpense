import { useState } from 'react'

import type {
  DeleteProjectMutation,
  DeleteProjectMutationVariables,
  FindProjectById,
} from 'types/graphql'

import { Link, routes, navigate } from '@cedarjs/router'
import { useMutation } from '@cedarjs/web'
import type { TypedDocumentNode } from '@cedarjs/web'
import { toast } from '@cedarjs/web/toast'

import { useAuth } from 'src/auth'
import { categoryColors } from 'src/lib/categoryColors'
import { formatCurrency, formatEnum, timeTag } from 'src/lib/formatters'

import { Badge } from '@/components/ui/Badge'
import type { BadgeProps } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Label } from '@/components/ui/Label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/Table'

const DELETE_PROJECT_MUTATION: TypedDocumentNode<
  DeleteProjectMutation,
  DeleteProjectMutationVariables
> = gql`
  mutation DeleteProjectMutation($id: Int!) {
    deleteProject(id: $id) {
      id
    }
  }
`

type ProjectData = NonNullable<FindProjectById['project']>
type TripData = NonNullable<ProjectData['trips'][number]>
type Status = TripData['reimbursementStatus']

// In the order a trip moves through them
const STATUSES: { status: Status; variant: BadgeProps['variant'] }[] = [
  { status: 'NOT_REQUESTED', variant: 'secondary' },
  { status: 'PENDING', variant: 'warning' },
  { status: 'REJECTED', variant: 'destructive' },
  { status: 'REIMBURSED', variant: 'success' },
  { status: 'RECEIVED', variant: 'info' },
]

const ALL = 'all'

const nok = (value: number) => `NOK ${formatCurrency(value)}`
const kg = (value: number) => `${formatCurrency(value)} kg CO₂e`

const fullName = (user: {
  firstName?: string | null
  lastName?: string | null
  email: string
}) => [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email

const sum = <T,>(items: T[], value: (item: T) => number) =>
  items.reduce((total, item) => total + value(item), 0)

const StatusBadge = ({ status }: { status: Status }) => (
  <Badge
    variant={STATUSES.find((s) => s.status === status)?.variant}
    className="text-nowrap"
  >
    {formatEnum(status)}
  </Badge>
)

const Metric = ({ title, value }: { title: string; value: string }) => (
  <Card>
    <CardHeader className="pb-2">
      <CardTitle className="text-sm font-medium text-muted-foreground">
        {title}
      </CardTitle>
    </CardHeader>
    <CardContent>
      <div className="text-2xl font-bold">{value}</div>
    </CardContent>
  </Card>
)

const CategoryBreakdown = ({
  title,
  rows,
  format,
}: {
  title: string
  rows: { category: string; value: number }[]
  format: (value: number) => string
}) => {
  const shown = rows
    .filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value)
  const total = sum(shown, (row) => row.value)
  // From all rows, so a category has the same color in both breakdowns
  const colors = categoryColors(rows.map((row) => row.category))

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {shown.length === 0 && (
          <p className="text-sm text-muted-foreground">Nothing registered.</p>
        )}
        {shown.map(({ category, value }) => (
          <div key={category}>
            <div className="mb-2 flex justify-between gap-4 text-sm">
              <span>{category}</span>
              <span className="text-nowrap">{format(value)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full"
                style={{
                  width: `${(value / total) * 100}%`,
                  backgroundColor: colors[category],
                }}
              />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

interface Props {
  project: ProjectData
}

const Project = ({ project }: Props) => {
  const { hasRole } = useAuth()
  const isAdmin = hasRole('admin')
  const [memberId, setMemberId] = useState(ALL)

  const [deleteProject] = useMutation(DELETE_PROJECT_MUTATION, {
    onCompleted: () => {
      toast.success('Project deleted')
      navigate(routes.projects())
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })

  const onDeleteClick = (id: DeleteProjectMutationVariables['id']) => {
    if (confirm('Are you sure you want to delete project ' + id + '?')) {
      deleteProject({ variables: { id } })
    }
  }

  const allTrips = project.trips
    .map((trip) => ({
      ...trip,
      cost: sum(trip.expenses, (e) => e.nokAmount),
      emissions: sum(trip.expenses, (e) => e.totalCo2Emissions),
    }))
    .sort((a, b) => b.startDate.localeCompare(a.startDate))

  // Only members with trips in this project: filtering on others shows nothing
  const members = [
    ...new Map(allTrips.map(({ user }) => [user.id, user])).values(),
  ].sort((a, b) => fullName(a).localeCompare(fullName(b)))

  const trips =
    memberId === ALL
      ? allTrips
      : allTrips.filter((trip) => String(trip.user.id) === memberId)

  const expenses = trips.flatMap((trip) => trip.expenses)
  const categories = [...new Set(expenses.map((e) => e.category.name))]
  const byCategory = (value: (e: (typeof expenses)[number]) => number) =>
    categories.map((category) => ({
      category,
      value: sum(
        expenses.filter((e) => e.category.name === category),
        value
      ),
    }))

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-bold">{project.name}</h1>
            <Badge variant={project.active ? 'success' : 'secondary'}>
              {project.active ? 'Active' : 'Inactive'}
            </Badge>
          </div>
          {project.description && <p>{project.description}</p>}
          <p className="text-sm text-muted-foreground">
            Created {timeTag(project.createdAt)}
            {project.createdBy && ` by ${fullName(project.createdBy)}`}
          </p>
        </div>
        {isAdmin && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to={routes.editProject({ id: project.id })}>Edit</Link>
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => onDeleteClick(project.id)}
            >
              Delete
            </Button>
          </div>
        )}
      </header>

      {isAdmin ? (
        members.length > 0 && (
          <div className="max-w-xs">
            <Label htmlFor="member-filter">Member</Label>
            <Select value={memberId} onValueChange={setMemberId}>
              <SelectTrigger id="member-filter">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All members</SelectItem>
                {members.map((user) => (
                  <SelectItem key={user.id} value={String(user.id)}>
                    {fullName(user)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )
      ) : (
        <p className="text-sm text-muted-foreground">
          Showing your own trips in this project.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Metric
          title="Total cost"
          value={nok(sum(trips, (trip) => trip.cost))}
        />
        <Metric
          title="Total emissions"
          value={kg(sum(trips, (trip) => trip.emissions))}
        />
        <Metric title="Trips" value={String(trips.length)} />
      </div>

      {trips.length === 0 ? (
        <Card>
          <CardContent className="p-6 sm:p-6">
            No trips in this project yet.{' '}
            <Link to={routes.newTrip()} className="underline">
              Create one?
            </Link>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Reimbursement status</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-wrap gap-x-8 gap-y-4">
                {STATUSES.map(({ status }) => {
                  const inStatus = trips.filter(
                    (trip) => trip.reimbursementStatus === status
                  )
                  if (inStatus.length === 0) return null
                  return (
                    <li key={status} className="space-y-1">
                      <StatusBadge status={status} />
                      <div className="text-sm">
                        {inStatus.length}{' '}
                        {inStatus.length === 1 ? 'trip' : 'trips'},{' '}
                        {nok(sum(inStatus, (trip) => trip.cost))}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <CategoryBreakdown
              title="Cost by category"
              rows={byCategory((e) => e.nokAmount)}
              format={nok}
            />
            <CategoryBreakdown
              title="Emissions by category"
              rows={byCategory((e) => e.totalCo2Emissions)}
              format={kg}
            />
          </div>

          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Trip</TableHead>
                  {isAdmin && <TableHead>Member</TableHead>}
                  <TableHead>Dates</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Expenses</TableHead>
                  <TableHead className="text-right">Cost (NOK)</TableHead>
                  <TableHead className="text-right">
                    Emissions (kg CO₂e)
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {trips.map((trip) => (
                  <TableRow key={trip.id}>
                    <TableCell>
                      <Link
                        to={routes.trip({ id: trip.id })}
                        className="underline"
                      >
                        {trip.name}
                      </Link>
                    </TableCell>
                    {isAdmin && <TableCell>{fullName(trip.user)}</TableCell>}
                    <TableCell className="text-nowrap">
                      {trip.startDate.slice(0, 10)} –{' '}
                      {trip.endDate.slice(0, 10)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={trip.reimbursementStatus} />
                    </TableCell>
                    <TableCell className="text-right">
                      {trip.expenses.length}
                    </TableCell>
                    <TableCell className="text-nowrap text-right">
                      {formatCurrency(trip.cost)}
                    </TableCell>
                    <TableCell className="text-nowrap text-right">
                      {formatCurrency(trip.emissions)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  )
}

export default Project
