import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { phase3Client } from '../api/phase3-client';
import { useAuth } from '../auth/AuthContext';
import { SketchCard } from '../design-system/SketchCard';
import { SketchTag } from '../design-system/SketchTag';

export function NotificationsPage() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  const notifications = useQuery({
    queryKey: ['notifications', accessToken],
    enabled: Boolean(accessToken),
    queryFn: () => {
      if (!accessToken) throw new Error('Sign in to view notifications.');
      return phase3Client.listNotifications(accessToken);
    },
  });
  const markRead = useMutation({
    mutationFn: (id: string) => {
      if (!accessToken) throw new Error('Sign in to update notifications.');
      return phase3Client.markNotificationRead(accessToken, id);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['notifications', accessToken],
      });
    },
  });

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <SketchTag>Little updates</SketchTag>
        <h1 className="font-heading text-4xl font-semibold">Notifications</h1>
      </section>
      {notifications.isLoading && (
        <p className="text-pencil" role="status">
          Loading notifications…
        </p>
      )}
      {notifications.error && (
        <p className="text-ink" role="alert">
          {notifications.error.message}
        </p>
      )}
      {notifications.data?.length === 0 && (
        <SketchCard>
          <p className="text-pencil">No updates yet.</p>
        </SketchCard>
      )}
      <ul className="space-y-3">
        {notifications.data?.map((notification) => (
          <li key={notification.id}>
            <SketchCard
              className={`flex flex-wrap items-start justify-between gap-4 ${
                notification.readAt ? 'opacity-70' : ''
              }`}
            >
              <div>
                <h2 className="font-heading text-xl font-semibold">
                  {notification.title}
                </h2>
                <p className="mt-1">{notification.body}</p>
                {notification.type === 'ESCROW_INSPECTION_LINK' &&
                  typeof notification.data?.escrowId === 'string' && (
                    <Link
                      className="mt-2 inline-flex min-h-11 items-center underline underline-offset-4"
                      to={`/inspection/${encodeURIComponent(notification.data.escrowId)}`}
                    >
                      Review inspection
                    </Link>
                  )}
                <p className="mt-2 text-xs text-pencil">
                  {new Date(notification.createdAt).toLocaleString()}
                </p>
              </div>
              {!notification.readAt && (
                <button
                  className="min-h-11 rounded-lg px-3 text-sm underline underline-offset-4"
                  disabled={markRead.isPending}
                  onClick={() => markRead.mutate(notification.id)}
                  type="button"
                >
                  Mark read
                </button>
              )}
            </SketchCard>
          </li>
        ))}
      </ul>
      {markRead.error && (
        <p className="text-ink" role="alert">
          {markRead.error.message}
        </p>
      )}
    </div>
  );
}
