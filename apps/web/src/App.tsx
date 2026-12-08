import { useState } from 'react';
import {
  Link,
  NavLink,
  Outlet,
  Route,
  Routes,
  useNavigate,
} from 'react-router-dom';
import { authErrorMessage } from './api/auth-client';
import { useAuth } from './auth/AuthContext';
import { ProtectedRoute } from './auth/ProtectedRoute';
import { SketchCard } from './design-system/SketchCard';
import { SketchDivider } from './design-system/SketchDivider';
import { SketchButton } from './design-system/SketchButton';
import { SketchTag } from './design-system/SketchTag';
import { Pebble } from './design-system/Pebble';
import { DesignSystemPage } from './pages/DesignSystemPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { SetPinPage } from './pages/SetPinPage';
import { WalletPage } from './pages/WalletPage';
import { ContactsPage } from './pages/ContactsPage';
import { MyQrPage } from './pages/MyQrPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ScanPayPage } from './pages/ScanPayPage';
import { SendPage } from './pages/SendPage';
import { TransactionsPage } from './pages/TransactionsPage';

const navigation = [
  { label: 'Home', to: '/' },
  { label: 'Pay later', to: '/pay-later' },
  { label: 'Wallet', to: '/wallet' },
  { label: 'Contacts', to: '/contacts' },
  { label: 'Send', to: '/send' },
  { label: 'Scan & Pay', to: '/scan-pay' },
  { label: 'History', to: '/transactions' },
  { label: 'My QR', to: '/my-qr' },
  { label: 'Updates', to: '/notifications' },
  { label: 'Card', to: '/card' },
];

function AppShell() {
  const { error: authError, logout, user } = useAuth();
  const navigate = useNavigate();
  const [logoutError, setLogoutError] = useState<string | null>(null);

  async function handleLogout() {
    setLogoutError(null);
    try {
      await logout();
      navigate('/login');
    } catch (error) {
      setLogoutError(authErrorMessage(error, 'We could not sign you out.'));
    }
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="border-b border-shade">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link
            aria-label="Pebble home"
            className="flex items-center gap-2 rounded-sm font-heading text-2xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
            to="/"
          >
            <Pebble decorative size={36} />
            Pebble
          </Link>
          <nav
            aria-label="Primary navigation"
            className="max-w-full overflow-x-auto"
          >
            <ul className="flex min-w-max items-center gap-1">
              {navigation.map(({ label, to }) => (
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
            </ul>
          </nav>
          <div className="flex items-center gap-2">
            {user ? (
              <>
                <Link
                  className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ink"
                  to="/set-pin"
                >
                  {user.hasPin ? 'Transaction PIN' : 'Set PIN'}
                </Link>
                <SketchButton
                  className="min-h-10 px-4 py-1 text-sm"
                  onClick={() => void handleLogout()}
                  variant="secondary"
                >
                  Sign out
                </SketchButton>
              </>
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
                  Join Pebble
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        {(authError || logoutError) && (
          <p className="mb-6 text-sm text-ink" role="status">
            {logoutError ?? authError}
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

function HomePage() {
  return (
    <div className="space-y-8">
      <section className="max-w-2xl space-y-4">
        <SketchTag>Design foundation</SketchTag>
        <h1 className="font-heading text-4xl font-semibold leading-tight sm:text-5xl">
          A thoughtful home for Pebble.
        </h1>
        <p className="max-w-xl text-lg leading-relaxed text-pencil">
          A thoughtful wallet for sending Pebbles, keeping up with people, and
          making every payment easy to follow.
        </p>
        <Link
          className="inline-flex min-h-11 items-center rounded-full border border-ink px-5 font-medium text-ink transition-colors hover:bg-shade focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          to="/design"
        >
          Review the design system
        </Link>
      </section>
      <SketchCard className="max-w-xl">
        <div className="flex items-center gap-4">
          <Pebble decorative size={56} />
          <div>
            <h2 className="font-heading text-xl font-semibold">
              Just getting started
            </h2>
            <p className="mt-1 text-pencil">
              Your Pebbles live here, ready for the next phase.
            </p>
          </div>
        </div>
      </SketchCard>
    </div>
  );
}

function PlaceholderPage({ title }: { title: string }) {
  return (
    <section className="space-y-4">
      <SketchTag>Coming later</SketchTag>
      <h1 className="font-heading text-4xl font-semibold">{title}</h1>
      <p className="text-pencil">
        This page is a placeholder; feature behavior is not implemented.
      </p>
      <Link
        className="inline-block min-h-11 pt-2 underline underline-offset-4"
        to="/design"
      >
        Review the design system
      </Link>
    </section>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="design" element={<DesignSystemPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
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
              <PlaceholderPage title="Pay later" />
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
          path="card"
          element={
            <ProtectedRoute>
              <PlaceholderPage title="Card" />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<PlaceholderPage title="Page not found" />} />
      </Route>
    </Routes>
  );
}
