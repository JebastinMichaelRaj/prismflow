import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { PageLoader } from './components/ui/Feedback';
import AppLayout from './layouts/AppLayout';
import { GuestOnly, RedirectHome, RequireAuth } from './routes/guards';
import { ForgotPassword, ResetPassword } from './pages/auth/Recovery';
import { Login, PortalChooser } from './pages/auth/Login';
import Register from './pages/auth/Register';
import Account from './pages/Account';
import Notifications from './pages/Notifications';
import NewTicket from './pages/tickets/NewTicket';
import TicketDetail from './pages/tickets/TicketDetail';
import TicketsPage from './pages/tickets/TicketsPage';
import AdminDashboard from './pages/dashboards/AdminDashboard';
import StaffDashboard from './pages/dashboards/StaffDashboard';
import TesterDashboard from './pages/dashboards/TesterDashboard';
import UserDashboard from './pages/dashboards/UserDashboard';

// heavier admin screens are split out of the main bundle
const Dispatch = lazy(() => import('./pages/admin/Dispatch'));
const Users = lazy(() => import('./pages/admin/Users'));
const Settings = lazy(() => import('./pages/admin/Settings'));
const Reports = lazy(() => import('./pages/admin/Reports'));
const Audit = lazy(() => import('./pages/admin/Audit'));

const NotFound = () => (
  <div className="card mx-auto mt-10 max-w-md p-10 text-center"><p className="text-4xl font-semibold">404</p><p className="mt-2 text-sm text-muted">That page doesn’t exist.</p></div>
);

export default function App() {
  return (
    <Suspense fallback={<div className="p-8"><PageLoader /></div>}>
      <Routes>
        <Route element={<GuestOnly />}>
          <Route path="/login" element={<PortalChooser />} />
          <Route path="/login/:portal" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
        </Route>
        <Route path="/" element={<RedirectHome />} />
        <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route element={<RequireAuth roles={['ADMIN']} />}>
              <Route path="/admin" element={<AdminDashboard />} />
              <Route path="/admin/dispatch" element={<Dispatch />} />
              <Route path="/admin/users" element={<Users />} />
              <Route path="/admin/reports" element={<Reports />} />
              <Route path="/admin/audit" element={<Audit />} />
              <Route path="/admin/settings" element={<Settings />} />
            </Route>
            <Route element={<RequireAuth roles={['STAFF']} />}><Route path="/staff" element={<StaffDashboard />} /></Route>
            <Route element={<RequireAuth roles={['TESTER']} />}><Route path="/qa" element={<TesterDashboard />} /></Route>
            <Route element={<RequireAuth roles={['USER']} />}><Route path="/portal" element={<UserDashboard />} /></Route>
            <Route path="/tickets" element={<TicketsPage />} />
            <Route element={<RequireAuth roles={['USER', 'ADMIN']} />}><Route path="/tickets/new" element={<NewTicket />} /></Route>
            <Route path="/tickets/:id" element={<TicketDetail />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="/account" element={<Account />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
