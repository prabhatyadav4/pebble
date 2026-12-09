import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { registerInputSchema } from '@pebble/shared';
import { authErrorMessage } from '../api/auth-client';
import { AuthLayout } from '../auth/AuthLayout';
import { useAuth } from '../auth/AuthContext';
import { SketchButton } from '../design-system/SketchButton';
import { SketchInput } from '../design-system/SketchInput';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setIsSubmitting(true);

    try {
      await register(registerInputSchema.parse({ email, username, password }));
      navigate('/login', { replace: true, state: { registered: true } });
    } catch (submitError) {
      setFormError(authErrorMessage(submitError));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout
      description="Create an account to begin using Pebble."
      title="Create your account"
    >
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
          autoComplete="username"
          hint="3–32 letters, numbers, or underscores."
          label="Username"
          onChange={(event) => setUsername(event.target.value)}
          required
          value={username}
        />
        <SketchInput
          autoComplete="new-password"
          hint="Use at least 6 characters."
          label="Password"
          onChange={(event) => setPassword(event.target.value)}
          required
          showPasswordToggle
          type="password"
          value={password}
        />
        <SketchButton className="w-full" disabled={isSubmitting} type="submit">
          {isSubmitting ? 'Creating account…' : 'Create account'}
        </SketchButton>
      </form>
      <p className="text-sm text-pencil">
        Already have an account?{' '}
        <Link
          className="font-medium text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink"
          to="/login"
        >
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
