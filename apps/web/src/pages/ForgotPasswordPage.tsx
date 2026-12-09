import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AuthLayout } from '../auth/AuthLayout';
import { SketchButton } from '../design-system/SketchButton';
import { SketchInput } from '../design-system/SketchInput';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [requestAttempted, setRequestAttempted] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRequestAttempted(true);
  }

  return (
    <AuthLayout
      description="Request a reset link for your Pebble account."
      title="Forgot your password?"
    >
      <p className="text-sm text-pencil">
        Password recovery is not available yet because email delivery has not
        been configured.
      </p>
      {requestAttempted && (
        <p className="text-sm text-ink" role="status">
          No reset email was sent. Please use an account you can access.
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
        <SketchButton className="w-full" type="submit">
          Request reset link
        </SketchButton>
      </form>
      <Link
        className="inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink"
        to="/login"
      >
        Back to sign in
      </Link>
    </AuthLayout>
  );
}
