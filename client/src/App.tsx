import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { PortalLayout } from './layouts/PortalLayout';
import { FullScreenLoader, HomeRedirect, PublicOnly, RequireApprovedStudent, RequireAuth, RequireRole } from './routes/guards';
import LoginPage from './pages/auth/LoginPage';
import SetupPage from './pages/auth/SetupPage';
import StudentDashboardPage from './pages/student/DashboardPage';
import SubmitHazardPage from './pages/student/SubmitHazardPage';
import MyReportsPage from './pages/student/MyReportsPage';
import StudentReportDetailPage from './pages/student/ReportDetailPage';
import CampusHazardsPage from './pages/student/CampusHazardsPage';
import HazardDetailPage from './pages/student/HazardDetailPage';
import StudentNotificationsPage from './pages/student/NotificationsPage';
import ProfilePage from './pages/student/ProfilePage';
import { Link } from 'react-router-dom';
import { CampusBackground } from './components/Logo';

// The DRRMO/admin portal (charts, settings) is loaded only for staff, keeping the student bundle small.
const AdminDashboardPage = lazy(() => import('./pages/admin/DashboardPage'));
const ReportsPage = lazy(() => import('./pages/admin/ReportsPage'));
const StaffReportDetailPage = lazy(() => import('./pages/admin/StaffReportDetailPage'));
const AnalyticsPage = lazy(() => import('./pages/admin/AnalyticsPage'));
const AdminNotificationsPage = lazy(() => import('./pages/admin/NotificationsPage'));
const SettingsPage = lazy(() => import('./pages/admin/SettingsPage'));

function NotFound() {
  return (
    <div className="min-h-screen"><CampusBackground />
      <main className="flex min-h-screen items-center justify-center p-4"><div className="glass-strong max-w-md p-8 text-center">
        <p className="text-5xl font-bold text-brand">404</p><h1 className="mt-2 text-xl font-bold text-ink">Page not found</h1>
        <p className="mt-1 text-sm text-ink-muted">The page you are looking for does not exist or has moved.</p>
        <Link to="/" className="btn btn-primary mt-5">Go to my portal</Link>
      </div></main>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<FullScreenLoader />}>
      <Routes>
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/login" element={<PublicOnly><LoginPage /></PublicOnly>} />

        <Route element={<RequireAuth />}>
          <Route path="/setup" element={<SetupPage />} />

          <Route element={<RequireRole roles={['student']} />}>
            <Route element={<RequireApprovedStudent />}>
              <Route path="/student" element={<PortalLayout portal="student" />}>
                <Route index element={<StudentDashboardPage />} />
                <Route path="submit" element={<SubmitHazardPage />} />
                <Route path="reports" element={<MyReportsPage />} />
                <Route path="reports/:id" element={<StudentReportDetailPage />} />
                <Route path="hazards" element={<CampusHazardsPage />} />
                <Route path="hazards/:id" element={<HazardDetailPage />} />
                <Route path="notifications" element={<StudentNotificationsPage />} />
                <Route path="profile" element={<ProfilePage />} />
              </Route>
            </Route>
          </Route>

          <Route element={<RequireRole roles={['drrmo', 'admin']} />}>
            <Route path="/admin" element={<PortalLayout portal="admin" />}>
              <Route index element={<AdminDashboardPage />} />
              <Route path="reports" element={<ReportsPage title="All reports" subtitle="Every report submitted by students." emptyText="No reports have been submitted yet." />} />
              <Route path="pending" element={<ReportsPage view="pending" title="Pending verification" subtitle="New and under-review reports that still need a decision." emptyText="Nothing is waiting for verification. Nice work." />} />
              <Route path="active" element={<ReportsPage view="active" title="Active hazards" subtitle="Verified hazards that are not yet resolved." emptyText="There are no active hazards right now." />} />
              <Route path="in-progress" element={<ReportsPage view="in_progress" title="In progress" subtitle="Hazards that are being worked on." emptyText="Nothing is in progress at the moment." />} />
              <Route path="resolved" element={<ReportsPage view="resolved" title="Resolved reports" subtitle="Resolved and closed reports." emptyText="No reports have been resolved yet." />} />
              <Route path="reports/:id" element={<StaffReportDetailPage />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="notifications" element={<AdminNotificationsPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/admin" replace />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
