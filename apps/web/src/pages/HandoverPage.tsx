import { useEffect, useState, type FormEvent } from 'react';
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { escrowsClient } from '../api/escrows-client';
import { useAuth } from '../auth/AuthContext';
import { SketchButton } from '../design-system/SketchButton';
import { SketchCard } from '../design-system/SketchCard';
import { SketchInput } from '../design-system/SketchInput';

export function HandoverPage() {
  const { accessToken } = useAuth();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const qrCode = window.location.hash.slice(1);
  const [code, setCode] = useState(qrCode || searchParams.get('code') || '');
  const [error, setError] = useState<string | null>(null);

  const verify = useMutation({
    mutationFn: () => {
      if (!accessToken || !id) throw new Error('Sign in to verify handover.');
      return escrowsClient.verifyHandover(accessToken, id, code);
    },
    onSuccess: (escrow) => {
      setError(null);
      navigate(`/escrows/${encodeURIComponent(escrow.id)}`);
    },
    onError: (verifyError) => {
      setError(
        verifyError instanceof Error
          ? verifyError.message
          : 'We could not verify this handover.',
      );
    },
  });

  useEffect(() => {
    if (qrCode) {
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${window.location.search}`,
      );
    }
  }, [qrCode]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    verify.mutate();
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <section>
        <h1 className="font-heading text-4xl font-semibold">Verify handover</h1>
        <p className="mt-2 text-pencil">
          Sign in as the seller, then enter the buyer’s one-time QR code or PIN.
        </p>
      </section>
      <SketchCard>
        <form className="space-y-4" onSubmit={submit}>
          <SketchInput
            autoComplete="off"
            autoFocus
            label="One-time code or PIN"
            maxLength={64}
            onChange={(event) => setCode(event.target.value.trim())}
            required
            value={code}
          />
          {error && (
            <p className="text-sm text-ink" role="alert">
              {error}
            </p>
          )}
          <SketchButton
            className="w-full"
            disabled={verify.isPending || !accessToken}
            type="submit"
          >
            {verify.isPending ? 'Verifying…' : 'Verify and release'}
          </SketchButton>
        </form>
      </SketchCard>
      <Link className="underline underline-offset-4" to="/pay-later">
        Back to Pay Later
      </Link>
    </div>
  );
}
