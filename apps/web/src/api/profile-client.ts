import {
  profileSchema,
  profileUpdateInputSchema,
  receiveLinkSchema,
  userSearchQuerySchema,
  type Profile,
} from '@pebble/shared';
import { parseArray, request } from './phase3-http';

export const profileClient = {
  async getProfile(accessToken: string): Promise<Profile> {
    return profileSchema.parse(await request('profile', accessToken));
  },

  async getReceiveLink(accessToken: string): Promise<string> {
    const result = receiveLinkSchema.parse(
      await request('profile/receive-link', accessToken),
    );
    return result.url;
  },

  async updateProfile(
    accessToken: string,
    input: { displayName?: string; avatar?: string | null },
  ): Promise<Profile> {
    const parsedInput = profileUpdateInputSchema.parse(input);
    return profileSchema.parse(
      await request('profile', accessToken, {
        method: 'PATCH',
        body: parsedInput,
      }),
    );
  },

  async searchUsers(accessToken: string, username: string): Promise<Profile[]> {
    const query = userSearchQuerySchema.parse({ username });
    const params = new URLSearchParams({ username: query.username });
    const response = await request(
      `users/search?${params.toString()}`,
      accessToken,
    );
    return parseArray(response, (item) => profileSchema.parse(item));
  },

  async getUserByPublicId(
    accessToken: string,
    publicId: string,
  ): Promise<Profile> {
    return profileSchema.parse(
      await request(
        `users/public/${encodeURIComponent(publicId)}`,
        accessToken,
      ),
    );
  },
};
