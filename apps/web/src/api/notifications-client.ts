import { notificationSchema, type PebbleNotification } from '@pebble/shared';
import { parseArray, request } from './phase3-http';

export const notificationsClient = {
  async list(accessToken: string): Promise<PebbleNotification[]> {
    const response = await request('notifications', accessToken);
    return parseArray(response, (item) => notificationSchema.parse(item));
  },

  async markRead(accessToken: string, notificationId: string): Promise<void> {
    await request(
      `notifications/${encodeURIComponent(notificationId)}/read`,
      accessToken,
      { method: 'PATCH' },
    );
  },
};
