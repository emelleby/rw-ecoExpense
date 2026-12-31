// In this file, all Page components from 'src/pages` are auto-imported. Nested
// directories are supported, and should be uppercase. Each subdirectory will be
// prepended onto the component name.
//
// Examples:
//
// 'src/pages/HomePage/HomePage.js'         -> HomePage
// 'src/pages/Admin/BooksPage/BooksPage.js' -> AdminBooksPage
import { PrivateSet, Set, Router, Route } from '@cedarjs/router'
import type { WrapperProps } from '@cedarjs/router'

import AppshellLayout from 'src/layouts/AppshellLayout'
import ReportLayout from 'src/layouts/ReportLayout/ReportLayout'
import ScaffoldLayout from 'src/layouts/ScaffoldLayout'
import TasksLayout from 'src/layouts/TasksLayout/TasksLayout'

import { useAuth } from './auth'
import LoaderSpinner from './components/LoaderSpinner/LoaderSpinner'
import PageLoading from './components/ui/PageLoading'

const Routes = () => {
  return (
    <Router useAuth={useAuth}>
      <Route path="/" page={LoginPage} name="login" />

      <PrivateSet whileLoadingPage={LoaderSpinner} unauthenticated="login">
        <Route path="/onboarding" page={OnboardingPage} name="onboarding" />

        <PrivateSet unauthenticated="login" roles={['admin', 'member']}>
          <Set whileLoadingPage={PageLoading} wrap={(props: WrapperProps) => <AppshellLayout {...props} title="EcoExpense" />}>
            <Route path="/test" page={TestPage} name="test" />
            <Route path="/home" page={HomePage} name="homey" />
            <Route path="/profile" page={ProfilePage} name="profile" />
            <Route path="/organizations/new" page={CreateOrganizationPage} name="createOrganization" />
            <Route path="/organizations/join" page={JoinOrganizationPage} name="joinOrganization" />
            <Route path="/add-expense" page={AddExpensePage} name="addExpense" />
            <Route path="/projects" page={ProjectProjectsPage} name="projects" />
            <Route path="/projects/new" page={ProjectNewProjectPage} name="newProject" />
            <Route path="/projects/{id:Int}" page={ProjectProjectPage} name="project" />
            <Route path="/expenses/new" page={ExpenseNewExpensePage} name="newExpense" />
            <Route path="/expenses/{id:Int}/edit" page={ExpenseEditExpensePage} name="editExpense" />
            <Route path="/expenses/{id:Int}" page={ExpenseExpensePage} name="expense" />
            <Route path="/expenses" page={ExpenseExpensesPage} name="expenses" />
          </Set>

          <Set whileLoadingPage={PageLoading} wrap={(props: WrapperProps) => <AppshellLayout {...props} title="Trips" />}>
            <Route path="/trip/new" page={TripNewTripPage} name="newTrip" />
            <Route path="/trip/{id:Int}/edit" page={TripEditTripPage} name="editTrip" />
            <Route path="/trip/{id:Int}" page={TripTripPage} name="trip" />
            <Route path="/trips" page={TripTripsPage} name="trips" />
          </Set>

          <Set whileLoadingPage={PageLoading} wrap={(props: WrapperProps) => <AppshellLayout {...props} title="Users" titleTo="users" />}>
            <Route path="/users/{id:Int}/edit" page={UserEditUserPage} name="editUser" />
            <Route path="/users/{id:Int}" page={UserUserPage} name="user" />
            <Route path="/users" page={UserUsersPage} name="users" />
          </Set>
          <PrivateSet unauthenticated="homey" roles={['admin']}>
            <Set whileLoadingPage={PageLoading} wrap={(props: WrapperProps) => <AppshellLayout {...props} title="EcoExpense" />}>
              <Route path="/projects/{id:Int}/edit" page={ProjectEditProjectPage} name="editProject" />
            </Set>
            <Set whileLoadingPage={PageLoading} wrap={(props: WrapperProps) => <AppshellLayout {...props} title="Reimbursement requests" />}>
              <Route path="/reimbursements" page={ReimbursementReviewPage} name="reimbursementReview" />
            </Set>
            <Set whileLoadingPage={PageLoading} wrap={(props: WrapperProps) => <AppshellLayout {...props} title="Organization" titleTo="myOrganization" />}>
              <Route path="/organization" page={MyOrganizationPage} name="myOrganization" />
            </Set>
          </PrivateSet>
          <Set wrap={ReportLayout}>
            <Route path="/trip/{id:Int}/report" page={TripReportPage} name="tripReport" />
          </Set>
        </PrivateSet>
      </PrivateSet>
      <PrivateSet wrap={(props: WrapperProps) => <ScaffoldLayout {...props} title="Sectors" titleTo="sectors" buttonLabel="New Sector" buttonTo="newSector" />} whileLoadingPage={LoaderSpinner} unauthenticated="homey" roles={['superuser']}>
        <Route path="/admin/sectors/new" page={SectorNewSectorPage} name="newSector" />
        <Route path="/admin/sectors/{id:Int}/edit" page={SectorEditSectorPage} name="editSector" />
        <Route path="/admin/sectors/{id:Int}" page={SectorSectorPage} name="sector" />
        <Route path="/admin/sectors" page={SectorSectorsPage} name="sectors" />
      </PrivateSet>
      <PrivateSet wrap={(props: WrapperProps) => <TasksLayout {...props} title="Tasks" />} whileLoadingPage={LoaderSpinner} unauthenticated="homey" roles={['superuser']}>
        <Route path="/admin/tasks" page={TasksPage} name="tasks" />
      </PrivateSet>
      <PrivateSet wrap={(props: WrapperProps) => <AppshellLayout {...props} title="Manage users" />} whileLoadingPage={PageLoading} unauthenticated="homey" roles={['superuser']}>
        <Route path="/admin/manage-users" page={SuperuserManageUsersPage} name="manageUsers" />
      </PrivateSet>
      <PrivateSet wrap={(props: WrapperProps) => <ScaffoldLayout {...props} title="Organizations" titleTo="organizations" buttonLabel="New Organization" buttonTo="newOrganization" />} whileLoadingPage={LoaderSpinner} unauthenticated="homey" roles={['superuser']}>
        <Route path="/admin/organizations/new" page={OrganizationNewOrganizationPage} name="newOrganization" />
        <Route path="/admin/organizations/{id:Int}/edit" page={OrganizationEditOrganizationPage} name="editOrganization" />
        <Route path="/admin/organizations/{id:Int}" page={OrganizationOrganizationPage} name="organization" />
        <Route path="/admin/organizations" page={OrganizationOrganizationsPage} name="organizations" />
      </PrivateSet>
      <Route path="/shared/trip/{token:String}" page={SharedTripReportPage} name="sharedTripReport" />
      <Route notfound page={NotFoundPage} />
    </Router>
  )
}

export default Routes
