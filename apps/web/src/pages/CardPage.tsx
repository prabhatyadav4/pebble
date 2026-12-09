import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { phase3Client } from '../api/phase3-client';
import { profileClient } from '../api/profile-client';
import { useAuth } from '../auth/AuthContext';
import { SketchButton } from '../design-system/SketchButton';
import { SketchCard } from '../design-system/SketchCard';
import { SketchInput } from '../design-system/SketchInput';
import { SketchTag } from '../design-system/SketchTag';

export function CardPage() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  const [displayName, setDisplayName] = useState('');
  const [avatar, setAvatar] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  const profile = useQuery({
    queryKey: ['profile', accessToken],
    enabled: Boolean(accessToken),
    queryFn: () => {
      if (!accessToken) throw new Error('Sign in to manage your Pebble card.');
      return phase3Client.getProfile(accessToken);
    },
  });

  useEffect(() => {
    if (profile.data) {
      setDisplayName(profile.data.displayName);
      setAvatar(profile.data.avatar ?? '');
    }
  }, [profile.data]);

  const update = useMutation({
    mutationFn: () => {
      if (!accessToken) throw new Error('Your session expired.');
      return profileClient.updateProfile(accessToken, {
        displayName: displayName.trim(),
        avatar: avatar.trim() || null,
      });
    },
    onSuccess: async () => {
      setStatus('Your Pebble card is updated.');
      await queryClient.invalidateQueries({
        queryKey: ['profile', accessToken],
      });
    },
    onError: (error) => {
      setStatus(
        error instanceof Error
          ? error.message
          : 'We could not update your card.',
      );
    },
  });

  async function copyPublicLink() {
    if (!profile.data) return;
    const url = `${window.location.origin}/p/${encodeURIComponent(profile.data.username)}`;
    try {
      await navigator.clipboard.writeText(url);
      setStatus('Your public card link is copied.');
    } catch {
      setStatus(
        'Clipboard access is unavailable. You can copy the link below.',
      );
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus(null);
    update.mutate();
  }

  if (profile.isLoading) {
    return <p role="status">Preparing your Pebble card…</p>;
  }
  if (profile.error || !profile.data) {
    return (
      <p role="alert">
        {profile.error instanceof Error
          ? profile.error.message
          : 'We could not load your Pebble card.'}
      </p>
    );
  }

  const publicUrl = `${window.location.origin}/p/${encodeURIComponent(profile.data.username)}`;

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <section className="space-y-3">
        <SketchTag>Your public profile</SketchTag>
        <h1 className="font-heading text-4xl font-semibold">Pebble card</h1>
        <p className="text-pencil">
          Make your Pebble profile yours and share a link people can use to find
          you. Your balance and private details are never shown on this card.
        </p>
      </section>

      <SketchCard className="overflow-hidden bg-ink text-paper">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {profile.data.avatar ? (
              <img
                alt=""
                className="size-20 rounded-full border-2 border-paper/50 object-cover"
                src={profile.data.avatar}
              />
            ) : (
              <div
                aria-hidden="true"
                className="grid size-20 place-items-center rounded-full border-2 border-paper/50 font-heading text-3xl"
              >
                {profile.data.displayName.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div>
              <p className="font-heading text-2xl font-semibold">
                {profile.data.displayName}
              </p>
              <p className="text-paper/75">@{profile.data.username}</p>
            </div>
          </div>
          <div className="w-fit rounded-xl bg-paper p-3">
            <QRCodeSVG
              aria-label={`Public Pebble card for ${profile.data.displayName}`}
              bgColor="#fafaf8"
              fgColor="#222222"
              includeMargin
              level="M"
              size={144}
              value={publicUrl}
            />
          </div>
        </div>
        <div className="mt-6 border-t border-paper/30 pt-4">
          <p className="text-xs uppercase tracking-[0.18em] text-paper/75">
            Find me on Pebble
          </p>
          <p className="mt-1 break-all text-sm">{publicUrl}</p>
        </div>
      </SketchCard>

      <SketchCard className="space-y-5">
        <h2 className="font-heading text-2xl font-semibold">Edit your card</h2>
        <form className="space-y-4" onSubmit={save}>
          <SketchInput
            autoComplete="name"
            label="Display name"
            maxLength={60}
            onChange={(event) => setDisplayName(event.target.value)}
            required
            value={displayName}
          />
          <SketchInput
            autoComplete="url"
            hint="Use an image URL. Image uploads are not part of this phase."
            label="Avatar image URL (optional)"
            onChange={(event) => setAvatar(event.target.value)}
            type="url"
            value={avatar}
          />
          {status && (
            <p
              className="rounded-xl bg-shade p-3 text-sm"
              role={update.isError ? 'alert' : 'status'}
            >
              {status}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <SketchButton disabled={update.isPending} type="submit">
              {update.isPending ? 'Saving…' : 'Save card'}
            </SketchButton>
            <SketchButton
              onClick={() => void copyPublicLink()}
              type="button"
              variant="secondary"
            >
              Copy public link
            </SketchButton>
            <Link
              className="inline-flex min-h-11 items-center rounded-full px-4 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink"
              to={`/p/${encodeURIComponent(profile.data.username)}`}
            >
              Preview public card
            </Link>
          </div>
        </form>
      </SketchCard>
    </div>
  );
}
