import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import {
  futureFeaturesClient,
  unavailableFeatureMessage,
} from '../api/future-features-client';
import { SketchButton } from '../design-system/SketchButton';
import { SketchCard } from '../design-system/SketchCard';
import { SketchTag } from '../design-system/SketchTag';

export function PublicCardPage() {
  const { username } = useParams();
  const [notice, setNotice] = useState<string | null>(null);
  const card = useQuery({
    queryKey: ['public-card', username],
    enabled: Boolean(username),
    retry: false,
    queryFn: () => {
      if (!username) throw new Error('This Pebble card link is incomplete.');
      return futureFeaturesClient.cards.getPublic(username);
    },
  });

  if (card.isLoading) {
    return <p role="status">Finding this Pebble card…</p>;
  }
  if (card.error || !card.data) {
    return (
      <SketchCard className="mx-auto max-w-xl space-y-3">
        <h1 className="font-heading text-2xl font-semibold">
          This card is unavailable
        </h1>
        <p role="alert">
          {card.error
            ? unavailableFeatureMessage(card.error)
            : 'We could not find this Pebble profile.'}
        </p>
        <Link className="underline underline-offset-4" to="/">
          Go to Pebble
        </Link>
      </SketchCard>
    );
  }

  const profile = card.data;
  const publicUrl = `${window.location.origin}${window.location.pathname}`;

  return (
    <div className="mx-auto max-w-xl space-y-6 text-center">
      <section className="space-y-3">
        <SketchTag>Pebble profile</SketchTag>
        <h1 className="font-heading text-4xl font-semibold">
          A little introduction
        </h1>
      </section>
      <SketchCard className="space-y-5">
        {profile.avatar ? (
          <img
            alt=""
            className="mx-auto size-24 rounded-full object-cover"
            src={profile.avatar}
          />
        ) : (
          <div
            aria-hidden="true"
            className="mx-auto grid size-24 place-items-center rounded-full bg-shade font-heading text-4xl"
          >
            {profile.displayName.slice(0, 1).toUpperCase()}
          </div>
        )}
        <div>
          <p className="font-heading text-2xl font-semibold">
            {profile.displayName}
          </p>
          <p className="text-pencil">@{profile.username}</p>
        </div>
        <div className="mx-auto w-fit rounded-xl bg-white p-3">
          <QRCodeSVG
            aria-label={`Pebble profile QR code for ${profile.displayName}`}
            bgColor="#ffffff"
            fgColor="#222222"
            includeMargin
            size={160}
            value={publicUrl}
          />
        </div>
        <p className="text-sm text-pencil">
          This public profile shows no wallet balance or private account data.
        </p>
        <Link
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-ink px-5 font-medium text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          to={`/pay/${encodeURIComponent(profile.publicId)}`}
        >
          Sign in to send Pebbles
        </Link>
        <SketchButton
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(publicUrl);
              setNotice('Profile link copied.');
            } catch {
              setNotice('Clipboard access is unavailable on this device.');
            }
          }}
          variant="secondary"
        >
          Copy profile link
        </SketchButton>
        {notice && (
          <p className="text-sm text-pencil" role="status">
            {notice}
          </p>
        )}
      </SketchCard>
    </div>
  );
}
