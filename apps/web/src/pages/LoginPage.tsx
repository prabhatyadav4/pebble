import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { loginInputSchema } from '@pebble/shared';
import { authErrorMessage } from '../api/auth-client';
import { AuthLayout } from '../auth/AuthLayout';
import { useAuth } from '../auth/AuthContext';
import { SketchButton } from '../design-system/SketchButton';
import { SketchInput } from '../design-system/SketchInput';

type LoginLocationState = {
  from?: { pathname?: string };
  registered?: boolean;
};

export function LoginPage() {
  const { error: sessionError, login } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const locationState = location.state as LoginLocationState | null;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setIsSubmitting(true);

    try {
      const input = loginInputSchema.parse({ email, password });
      const user = await login(input);
      const destination =
        locationState?.from?.pathname ?? (user.hasPin ? '/wallet' : '/set-pin');
      navigate(destination, { replace: true });
    } catch (submitError) {
      setFormError(authErrorMessage(submitError));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout
      description="Sign in to continue to your Pebble account."
      title="Welcome back"
    >
      {locationState?.registered && (
        <p className="text-sm text-pencil" role="status">
          Account created. You can sign in now.
        </p>
      )}
      {sessionError && (
        <p className="text-sm text-ink" role="alert">
          {sessionError}
        </p>
      )}
      {formError && (
        <p className="text-sm text-ink" role="alert">
          {formError}
        </p>
      )}
      <form className="space-y-5" onSubmit={handleSubmit}>
        <SketchInput
          autoComplete="email"
          label="Email"
          onChange={(event) => setEmail(event.target.value)}
          required
          type="email"
          value={email}
        />
        <SketchInput
          autoComplete="current-password"
          label="Password"
          onChange={(event) => setPassword(event.target.value)}
          required
          showPasswordToggle
          type="password"
          value={password}
        />
        <SketchButton className="w-full" disabled={isSubmitting} type="submit">
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </SketchButton>
      </form>
      <p className="text-sm text-pencil">
        New to Pebble?{' '}
        <Link
          className="font-medium text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink"
          to="/register"
        >
          Create an account
        </Link>
      </p>
      <Link
        className="inline-flex min-h-11 items-center text-sm font-medium text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink"
        to="/forgot-password"
      >
        Forgot password?
      </Link>
    </AuthLayout>
  );
}
