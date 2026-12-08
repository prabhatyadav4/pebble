import { QRCodeSVG } from 'qrcode.react';
import { useQuery } from '@tanstack/react-query';
import { phase3Client } from '../api/phase3-client';
import { useAuth } from '../auth/AuthContext';
import { SketchCard } from '../design-system/SketchCard';
import { SketchTag } from '../design-system/SketchTag';

export function MyQrPage() {
  const { accessToken, user } = useAuth();
  const receiveLink = useQuery({
    queryKey: ['receive-link', accessToken],
    enabled: Boolean(accessToken),
    queryFn: () => {
      if (!accessToken) throw new Error('Sign in to show your receive QR.');
      return phase3Client.getReceiveLink(accessToken);
    },
  });
  if (!user || receiveLink.isLoading) {
    return <p role="status">Preparing your secure receive code…</p>;
  }
  if (receiveLink.error || !receiveLink.data) {
    return (
      <p className="text-ink" role="alert">
        {receiveLink.error?.message ?? 'We could not load your receive code.'}
      </p>
    );
  }

  const receiveUrl = receiveLink.data;

  return (
    <div className="mx-auto max-w-xl space-y-6 text-center">
      <section className="space-y-3">
        <SketchTag>Your receive code</SketchTag>
        <h1 className="font-heading text-4xl font-semibold">My Pebble QR</h1>
        <p className="text-pencil">
          Let someone scan this code to open a secure send screen. It contains
          your public profile link only—never an amount or secret.
        </p>
      </section>
      <SketchCard className="space-y-5">
        <div className="mx-auto w-fit rounded-2xl bg-white p-4">
          <QRCodeSVG
            aria-label={`Payment QR code for ${user.displayName}`}
            bgColor="#ffffff"
            fgColor="#222222"
            includeMargin
            level="M"
            size={256}
            value={receiveUrl}
          />
        </div>
        <div>
          <p className="font-heading text-xl font-semibold">
            {user.displayName}
          </p>
          <p className="text-sm text-pencil">@{user.username}</p>
        </div>
        <a
          className="inline-flex min-h-11 items-center underline underline-offset-4"
          href={receiveUrl}
        >
          Open your public payment link
        </a>
        <p className="break-all text-xs text-pencil">{receiveUrl}</p>
      </SketchCard>
    </div>
  );
}
