import { useEffect, useRef } from 'react';
import {
  Link,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from './auth/AuthContext';
import { ProtectedRoute } from './auth/ProtectedRoute';
import { SketchCard } from './design-system/SketchCard';
import { SketchDivider } from './design-system/SketchDivider';
import { SketchTag } from './design-system/SketchTag';
import { Pebble } from './design-system/Pebble';
import { DesignSystemPage } from './pages/DesignSystemPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ProfilePage } from './pages/ProfilePage';
import { SetPinPage } from './pages/SetPinPage';
import { WalletPage } from './pages/WalletPage';
import { ContactsPage } from './pages/ContactsPage';
import { MyQrPage } from './pages/MyQrPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ScanPayPage } from './pages/ScanPayPage';
import { SendPage } from './pages/SendPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { PayLaterPage } from './pages/PayLaterPage';
import { EscrowDetailPage } from './pages/EscrowDetailPage';
import { HandoverPage } from './pages/HandoverPage';
import { InspectionPage } from './pages/InspectionPage';
import { CardPage } from './pages/CardPage';
import { PublicCardPage } from './pages/PublicCardPage';
import { RewardsPage } from './pages/RewardsPage';
import { DisputesPage } from './pages/DisputesPage';
import { DisputeDetailPage } from './pages/DisputeDetailPage';
import { AdminDisputesPage } from './pages/AdminDisputesPage';

const primaryNavigation = [
  { label: 'Home', to: '/' },
  { label: 'Pay later', to: '/pay-later' },
  { label: 'Wallet', to: '/wallet' },
];

const navigationGroups = [
  {
    label: 'Pay',
    links: [
      { label: 'Send Pebbles', to: '/send' },
      { label: 'Scan & Pay', to: '/scan-pay' },
    ],
  },
  {
    label: 'People',
    links: [
      { label: 'Contacts', to: '/contacts' },
      { label: 'My QR', to: '/my-qr' },
      { label: 'Pebble card', to: '/card' },
    ],
  },
  {
    label: 'Activity',
    links: [
      { label: 'Transaction history', to: '/transactions' },
      { label: 'Disputes', to: '/disputes' },
      { label: 'Notifications', to: '/notifications' },
    ],
  },
  {
    label: 'Earn',
    links: [{ label: 'Earn Pebbles', to: '/rewards' }],
  },
];

function NavigationMenu({
  label,
  links,
}: {
  label: string;
  links: { label: string; to: string }[];
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const location = useLocation();
  const isActive = links.some(
    ({ to }) =>
      location.pathname === to || location.pathname.startsWith(`${to}/`),
  );

  useEffect(() => {
    if (detailsRef.current) detailsRef.current.open = false;
  }, [location.pathname]);

  return (
    <details
      className="group relative"
      onBlur={(event) => {
        const nextTarget = event.relatedTarget;
        if (
          !nextTarget ||
          !(nextTarget instanceof Node) ||
          !event.currentTarget.contains(nextTarget)
        ) {
          if (detailsRef.current) detailsRef.current.open = false;
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && detailsRef.current) {
          detailsRef.current.open = false;
          detailsRef.current.querySelector('summary')?.focus();
        }
      }}
      ref={detailsRef}
    >
      <summary
        className={`inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full px-3 text-sm font-medium transition-colors hover:bg-shade focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink [&::-webkit-details-marker]:hidden ${
          isActive ? 'bg-shade' : ''
        }`}
      >
        {label}
        <span aria-hidden="true" className="text-xs">
          ▾
        </span>
      </summary>
      <ul className="absolute left-0 top-full z-30 mt-2 min-w-52 rounded-2xl border border-pencil/30 bg-paper p-2 shadow-lg">
        {links.map(({ label: linkLabel, to }) => (
          <li key={to}>
            <NavLink
              className={({ isActive: linkIsActive }) =>
                `flex min-h-11 items-center rounded-xl px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                  linkIsActive
                    ? 'bg-shade text-ink'
                    : 'text-pencil hover:bg-shade hover:text-ink'
                }`
              }
              onClick={() => {
                if (detailsRef.current) detailsRef.current.open = false;
              }}
              to={to}
            >
              {linkLabel}
            </NavLink>
          </li>
        ))}
      </ul>
    </details>
  );
}

function AppShell() {
  const { error: authError, user } = useAuth();

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="border-b border-shade">
        <div className="mx-auto max-w-6xl px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              aria-label="Pebble home"
              className="flex items-center gap-2 rounded-sm font-heading text-2xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
              to="/"
            >
              <Pebble decorative size={36} />
              Pebble
            </Link>
            <div className="flex items-center gap-2">
              {user ? (
                <NavLink
                  aria-label="Profile"
                  className={({ isActive }) =>
                    `inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-ink transition-colors hover:bg-shade focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                      isActive ? 'bg-shade' : ''
                    }`
                  }
                  title="Profile"
                  to="/profile"
                >
                  <svg
                    aria-hidden="true"
                    className="h-6 w-6"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.7"
                    viewBox="0 0 24 24"
                  >
                    <circle cx="12" cy="8" r="3.25" />
                    <path d="M5 20c.7-3.2 3.2-5 7-5s6.3 1.8 7 5" />
                  </svg>
                </NavLink>
              ) : (
                <>
                  <Link
                    className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-ink focus-visible:outline-2 focus-visible:outline-ink"
                    to="/login"
                  >
                    Sign in
                  </Link>
                  <Link
                    className="inline-flex min-h-11 items-center rounded-full bg-ink px-4 text-sm font-medium text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                    to="/register"
                  >
                    Create account
                  </Link>
                </>
              )}
            </div>
          </div>
          <nav aria-label="Main navigation" className="mt-3">
            <ul className="flex flex-wrap items-center gap-1">
              {primaryNavigation.map(({ label, to }) => (
                <li key={to}>
                  <NavLink
                    className={({ isActive }) =>
                      `inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-ink transition-colors hover:bg-shade focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                        isActive ? 'bg-shade' : ''
                      }`
                    }
                    end={to === '/'}
                    to={to}
                  >
                    {label}
                  </NavLink>
                </li>
              ))}
              {navigationGroups.map((group) => (
                <li key={group.label}>
                  <NavigationMenu label={group.label} links={group.links} />
                </li>
              ))}
              {user?.role === 'ADMIN' && (
                <li>
                  <NavLink
                    className={({ isActive }) =>
                      `inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                        isActive ? 'bg-shade' : 'hover:bg-shade'
                      }`
                    }
                    to="/admin/disputes"
                  >
                    Admin
                  </NavLink>
                </li>
              )}
            </ul>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        {authError && (
          <p className="mb-6 text-sm text-ink" role="status">
            {authError}
          </p>
        )}
        <Outlet />
      </main>
      <footer className="mx-auto max-w-6xl px-4 pb-8 sm:px-6">
        <SketchDivider />
        <p className="pt-4 text-sm text-pencil">
          A little more human, one Pebble at a time.
        </p>
      </footer>
    </div>
  );
}

function NotFoundPage() {
  return (
    <section className="space-y-4">
      <SketchTag>Not found</SketchTag>
      <h1 className="font-heading text-4xl font-semibold">Page not found</h1>
      <p className="text-pencil">
        We couldn’t find the page you’re looking for.
      </p>
      <Link
        className="inline-block min-h-11 pt-2 underline underline-offset-4"
        to="/"
      >
        Return home
      </Link>
    </section>
  );
}

function AdminOnly({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (!user || user.role !== 'ADMIN') {
    return (
      <SketchCard className="space-y-2" role="alert">
        <h1 className="font-heading text-2xl font-semibold">
          Administrator access required
        </h1>
        <p className="text-pencil">
          This area is reserved for Pebble administrators.
        </p>
        <Link className="inline-flex min-h-11 items-center underline" to="/">
          Return home
        </Link>
      </SketchCard>
    );
  }
  return children;
}

export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="design" element={<DesignSystemPage />} />
        <Route path="p/:username" element={<PublicCardPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        <Route
          path="profile"
          element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="set-pin"
          element={
            <ProtectedRoute>
              <SetPinPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="pay-later"
          element={
            <ProtectedRoute>
              <PayLaterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="escrows/:id"
          element={
            <ProtectedRoute>
              <EscrowDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="handover/:id"
          element={
            <ProtectedRoute>
              <HandoverPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="inspection/:id"
          element={
            <ProtectedRoute>
              <InspectionPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="wallet"
          element={
            <ProtectedRoute>
              <WalletPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="contacts"
          element={
            <ProtectedRoute>
              <ContactsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="send"
          element={
            <ProtectedRoute>
              <SendPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="pay/:publicId"
          element={
            <ProtectedRoute>
              <SendPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="scan-pay"
          element={
            <ProtectedRoute>
              <ScanPayPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="transactions"
          element={
            <ProtectedRoute>
              <TransactionsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="my-qr"
          element={
            <ProtectedRoute>
              <MyQrPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="notifications"
          element={
            <ProtectedRoute>
              <NotificationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="rewards"
          element={
            <ProtectedRoute>
              <RewardsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="disputes"
          element={
            <ProtectedRoute>
              <DisputesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="disputes/:id"
          element={
            <ProtectedRoute>
              <DisputeDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="card"
          element={
            <ProtectedRoute>
              <CardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="admin/disputes"
          element={
            <ProtectedRoute>
              <AdminOnly>
                <AdminDisputesPage />
              </AdminOnly>
            </ProtectedRoute>
          }
        />
        <Route
          path="admin/disputes/:id"
          element={
            <ProtectedRoute>
              <AdminOnly>
                <AdminDisputesPage />
              </AdminOnly>
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
