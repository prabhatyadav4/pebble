import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { inspectionClient } from '../api/inspection-client';
import { escrowsClient } from '../api/escrows-client';
import { PebbleApiError } from '../api/phase3-http';
import { useAuth } from '../auth/AuthContext';
import { SketchButton } from '../design-system/SketchButton';
import { SketchCard } from '../design-system/SketchCard';
import { SketchInput } from '../design-system/SketchInput';
import { SketchTag } from '../design-system/SketchTag';

export function InspectionPage() {
  const { accessToken, user } = useAuth();
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const token = searchParams.get('token') ?? undefined;
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const escrowQuery = useQuery({
    queryKey: ['escrow', accessToken, id],
    enabled: Boolean(accessToken && id),
    queryFn: () => {
      if (!accessToken || !id)
        throw new Error('Sign in to review this escrow.');
      return escrowsClient.get(accessToken, id);
    },
  });
  const inspectionQuery = useQuery({
    queryKey: ['inspection', accessToken, id, token],
    enabled: Boolean(accessToken && id),
    queryFn: async () => {
      if (!accessToken || !id)
        throw new Error('Sign in to review this inspection.');
      try {
        return await inspectionClient.get(accessToken, id, token);
      } catch (inspectionError) {
        if (
          token ||
          !(inspectionError instanceof PebbleApiError) ||
          inspectionError.status !== 401
        ) {
          throw inspectionError;
        }
        const link = await inspectionClient.createLink(accessToken, id);
        const nextToken = new URL(link).searchParams.get('token');
        if (!nextToken) throw new Error('The inspection link was invalid.');
        return inspectionClient.get(accessToken, id, nextToken);
      }
    },
  });

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ['inspection', accessToken, id],
      }),
      queryClient.invalidateQueries({ queryKey: ['escrow', accessToken, id] }),
      queryClient.invalidateQueries({ queryKey: ['escrows', accessToken] }),
      queryClient.invalidateQueries({ queryKey: ['wallet', accessToken] }),
      queryClient.invalidateQueries({
        queryKey: ['transactions', accessToken],
      }),
    ]);
  };
  const runAction = useMutation({
    mutationFn: async (
      action: 'upload' | 'set-code' | 'verify-code' | 'approve' | 'reject',
    ) => {
      if (!accessToken || !id) throw new Error('Your session expired.');
      if (action === 'upload') {
        if (!file) throw new Error('Choose an image first.');
        if (file.size > 5 * 1024 * 1024)
          throw new Error('Images must be 5 MB or smaller.');
        return inspectionClient.uploadProof(accessToken, id, file);
      }
      if (action === 'set-code')
        return inspectionClient.setCode(accessToken, id, code);
      if (action === 'verify-code')
        return inspectionClient.verifyCode(accessToken, id, code);
      if (action === 'approve')
        return inspectionClient.approve(accessToken, id, pin);
      return inspectionClient.reject(accessToken, id, reason);
    },
    onSuccess: async (_result, action) => {
      setError(null);
      setMessage(
        action === 'upload'
          ? 'Proof image uploaded securely.'
          : action === 'set-code'
            ? 'Verification code saved.'
            : action === 'verify-code'
              ? 'The seller’s code is correct. Enter your PIN to release.'
              : action === 'approve'
                ? 'Inspection approved; Pebbles have been released.'
                : 'Inspection rejected; the escrow is now disputed.',
      );
      if (action === 'upload') setFile(null);
      if (action === 'approve' || action === 'reject') {
        setPin('');
        setReason('');
      }
      await invalidate();
    },
    onError: (actionError) => {
      setMessage(null);
      setError(
        actionError instanceof Error
          ? actionError.message
          : 'We could not update this inspection.',
      );
    },
  });

  useEffect(() => {
    if (inspectionQuery.data && token) {
      setSearchParams({}, { replace: true });
    }
  }, [inspectionQuery.data, setSearchParams, token]);

  useEffect(() => {
    if (inspectionQuery.error) {
      setError(
        inspectionQuery.error instanceof Error
          ? inspectionQuery.error.message
          : 'We could not load the inspection.',
      );
    }
  }, [inspectionQuery.error]);

  if (escrowQuery.isLoading || inspectionQuery.isLoading) {
    return <p role="status">Loading inspection…</p>;
  }
  if (
    escrowQuery.error ||
    inspectionQuery.error ||
    !escrowQuery.data ||
    !inspectionQuery.data
  ) {
    return (
      <p className="text-ink" role="alert">
        {error ?? 'This inspection is unavailable.'}
      </p>
    );
  }

  const escrow = escrowQuery.data;
  const inspection = inspectionQuery.data;
  const isBuyer = escrow.buyerId === user?.id;
  const isSeller = escrow.sellerId === user?.id;

  function submit(
    event: FormEvent<HTMLFormElement>,
    action: 'upload' | 'set-code' | 'verify-code' | 'approve' | 'reject',
  ) {
    event.preventDefault();
    setError(null);
    runAction.mutate(action);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="space-y-3">
        <SketchTag>Inspection</SketchTag>
        <h1 className="font-heading text-4xl font-semibold">
          Take a closer look
        </h1>
        <p className="text-pencil">
          Proof for the escrow with{' '}
          {isBuyer ? escrow.seller.displayName : escrow.buyer.displayName}.
          Evidence links expire{' '}
          {new Date(inspection.expiresAt).toLocaleString()}.
        </p>
      </section>

      {error && (
        <p className="rounded-xl bg-shade p-4" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="rounded-xl bg-shade p-4" role="status">
          {message}
        </p>
      )}

      <SketchCard className="space-y-4">
        <h2 className="font-heading text-xl font-semibold">Seller proof</h2>
        {inspection.proofs.length === 0 ? (
          <p className="text-pencil">No images have been added yet.</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {inspection.proofs.map((proof) => (
              <li key={proof.id}>
                <a href={proof.url} rel="noreferrer" target="_blank">
                  <img
                    alt="Seller-provided escrow proof"
                    className="w-full rounded-xl border border-pencil/30"
                    src={proof.url}
                  />
                </a>
              </li>
            ))}
          </ul>
        )}
        {isSeller && escrow.status === 'DELIVERED' && (
          <form
            className="space-y-4"
            onSubmit={(event) => submit(event, 'upload')}
          >
            <label className="block space-y-2">
              <span className="font-medium">
                Upload proof (JPEG, PNG or WebP; up to 5 MB)
              </span>
              <input
                accept="image/jpeg,image/png,image/webp"
                className="block min-h-11 w-full rounded-xl border border-pencil/50 p-2"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                type="file"
              />
            </label>
            <SketchButton disabled={runAction.isPending || !file} type="submit">
              Upload proof
            </SketchButton>
          </form>
        )}
      </SketchCard>

      {isSeller && escrow.status === 'DELIVERED' && (
        <SketchCard className="space-y-4">
          <h2 className="font-heading text-xl font-semibold">
            Offline verification code
          </h2>
          <form
            className="space-y-4"
            onSubmit={(event) => submit(event, 'set-code')}
          >
            <SketchInput
              autoComplete="off"
              label="Code to give the buyer"
              maxLength={10}
              minLength={4}
              onChange={(event) => setCode(event.target.value)}
              required
              value={code}
            />
            <SketchButton disabled={runAction.isPending} type="submit">
              Save code
            </SketchButton>
          </form>
        </SketchCard>
      )}

      {isBuyer && escrow.status === 'DELIVERED' && (
        <SketchCard className="space-y-4">
          <h2 className="font-heading text-xl font-semibold">Your decision</h2>
          <form
            className="space-y-4"
            onSubmit={(event) => submit(event, 'verify-code')}
          >
            <SketchInput
              autoComplete="off"
              label="Seller’s offline code (optional)"
              maxLength={10}
              onChange={(event) => setCode(event.target.value)}
              value={code}
            />
            <SketchButton
              disabled={runAction.isPending || !code}
              variant="secondary"
              type="submit"
            >
              Verify code
            </SketchButton>
          </form>
          <form
            className="space-y-4"
            onSubmit={(event) => submit(event, 'approve')}
          >
            <SketchInput
              autoComplete="current-password"
              inputMode="numeric"
              label="Transaction PIN"
              maxLength={6}
              onChange={(event) => setPin(event.target.value)}
              pattern="[0-9]{4,6}"
              required
              type="password"
              value={pin}
            />
            <SketchButton disabled={runAction.isPending} type="submit">
              Approve and release
            </SketchButton>
          </form>
          <form
            className="space-y-4"
            onSubmit={(event) => submit(event, 'reject')}
          >
            <label className="block space-y-2">
              <span className="font-medium">Reason to dispute</span>
              <textarea
                className="min-h-24 w-full rounded-xl border border-pencil/50 bg-paper px-4 py-3"
                maxLength={280}
                minLength={5}
                onChange={(event) => setReason(event.target.value)}
                required
                value={reason}
              />
            </label>
            <SketchButton
              disabled={runAction.isPending}
              variant="secondary"
              type="submit"
            >
              Reject and dispute
            </SketchButton>
          </form>
        </SketchCard>
      )}

      <Link
        className="underline underline-offset-4"
        to={`/escrows/${encodeURIComponent(escrow.id)}`}
      >
        Back to escrow details
      </Link>
    </div>
  );
}
