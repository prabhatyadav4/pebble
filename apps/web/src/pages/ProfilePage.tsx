import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authErrorMessage } from '../api/auth-client';
import { useAuth } from '../auth/AuthContext';
import { SketchButton } from '../design-system/SketchButton';
import { SketchCard } from '../design-system/SketchCard';
import { SketchTag } from '../design-system/SketchTag';

export function ProfilePage() {
  const { logout, user } = useAuth();
  const navigate = useNavigate();
  const [logoutError, setLogoutError] = useState<string | null>(null);

  if (!user) {
    return (
      <p className="text-pencil" role="status">
        Restoring your profile…
      </p>
    );
  }

  async function handleLogout() {
    setLogoutError(null);
    try {
      await logout();
    } catch (error) {
      setLogoutError(authErrorMessage(error, 'We could not sign you out.'));
    } finally {
      navigate('/login', { replace: true });
    }
  }

  return (
    <section className="space-y-6">
      <header className="space-y-3">
        <SketchTag tone="ink">Your account</SketchTag>
        <h1 className="font-heading text-4xl font-semibold">Profile</h1>
        <p className="text-pencil">
          Manage your Pebble account and security settings.
        </p>
      </header>

      {logoutError && (
        <p className="text-sm text-ink" role="alert">
          {logoutError}
        </p>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <SketchCard className="space-y-4">
          <h2 className="font-heading text-2xl font-semibold">
            Account details
          </h2>
          <dl className="space-y-3">
            <div>
              <dt className="text-sm text-pencil">Display name</dt>
              <dd className="font-medium">{user.displayName}</dd>
            </div>
            <div>
              <dt className="text-sm text-pencil">Username</dt>
              <dd className="font-medium">@{user.username}</dd>
            </div>
            <div>
              <dt className="text-sm text-pencil">Email</dt>
              <dd className="font-medium">{user.email}</dd>
            </div>
          </dl>
        </SketchCard>

        <SketchCard className="space-y-4">
          <h2 className="font-heading text-2xl font-semibold">
            Transaction PIN
          </h2>
          <p className="text-pencil">
            {user.hasPin
              ? 'Change the PIN used to approve transactions.'
              : 'Set a PIN before making transactions that require verification.'}
          </p>
          <Link
            className="inline-flex min-h-11 items-center rounded-xl bg-ink px-5 py-2 font-medium text-paper focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
            to="/set-pin"
          >
            {user.hasPin ? 'Change transaction PIN' : 'Set transaction PIN'}
          </Link>
        </SketchCard>

        <SketchCard className="space-y-4">
          <h2 className="font-heading text-2xl font-semibold">Session</h2>
          <p className="text-pencil">Sign out of this Pebble account.</p>
          <SketchButton onClick={() => void handleLogout()} variant="secondary">
            Sign out
          </SketchButton>
        </SketchCard>
      </div>
    </section>
  );
}
