import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthLayout } from '../auth/AuthLayout';
import { useAuth } from '../auth/AuthContext';
import { authErrorMessage } from '../api/auth-client';
import { SketchButton } from '../design-system/SketchButton';
import { SketchInput } from '../design-system/SketchInput';

export function SetPinPage() {
  const { changePin, setPin, user } = useAuth();
  const navigate = useNavigate();
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSuccess(false);
    if (newPin !== confirmPin) {
      setFormError('The PINs do not match. Please try again.');
      return;
    }
    setIsSubmitting(true);

    try {
      if (user?.hasPin) {
        await changePin({ currentPin, newPin });
      } else {
        await setPin({ pin: newPin });
      }
      setSuccess(true);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
    } catch (submitError) {
      setFormError(authErrorMessage(submitError));
    } finally {
      setIsSubmitting(false);
    }
  }

  const pinInputProps = {
    autoComplete: 'new-password',
    inputMode: 'numeric' as const,
    maxLength: 6,
    pattern: '[0-9]{4,6}',
    type: 'password',
  };

  return (
    <AuthLayout
      description={
        user?.hasPin
          ? 'Choose a new 4 to 6 digit transaction PIN.'
          : 'Set a 4 to 6 digit PIN for transaction verification.'
      }
      title={user?.hasPin ? 'Change your PIN' : 'Set a transaction PIN'}
    >
      {formError && (
        <p className="text-sm text-ink" role="alert">
          {formError}
        </p>
      )}
      {success && (
        <div className="space-y-3">
          <p className="text-sm text-ink" role="status">
            Transaction PIN saved.
          </p>
          <SketchButton onClick={() => navigate('/wallet')} variant="secondary">
            Continue
          </SketchButton>
        </div>
      )}
      {!success && (
        <form className="space-y-5" onSubmit={handleSubmit}>
          {user?.hasPin && (
            <SketchInput
              {...pinInputProps}
              label="Current PIN"
              onChange={(event) => setCurrentPin(event.target.value)}
              required
              value={currentPin}
            />
          )}
          <SketchInput
            {...pinInputProps}
            autoComplete="new-password"
            hint="Use 4 to 6 digits."
            label={user?.hasPin ? 'New PIN' : 'Transaction PIN'}
            onChange={(event) => setNewPin(event.target.value)}
            required
            value={newPin}
          />
          <SketchInput
            {...pinInputProps}
            autoComplete="new-password"
            label="Confirm PIN"
            onChange={(event) => setConfirmPin(event.target.value)}
            required
            value={confirmPin}
          />
          <SketchButton
            className="w-full"
            disabled={isSubmitting}
            type="submit"
          >
            {isSubmitting ? 'Saving PIN…' : 'Save PIN'}
          </SketchButton>
        </form>
      )}
    </AuthLayout>
  );
}
