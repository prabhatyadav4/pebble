import {
  contactCreateInputSchema,
  contactSchema,
  contactUpdateInputSchema,
  type Contact,
  type ContactUpdateInput,
} from '@pebble/shared';
import { parseArray, request } from './phase3-http';

export const contactsClient = {
  async listContacts(accessToken: string): Promise<Contact[]> {
    const response = await request('contacts', accessToken);
    return parseArray(response, (item) => contactSchema.parse(item));
  },

  async addContact(
    accessToken: string,
    input: {
      toUserId?: string;
      publicId?: string;
      nickname?: string;
    },
  ): Promise<Contact> {
    const parsedInput = contactCreateInputSchema.parse(input);
    return contactSchema.parse(
      await request('contacts', accessToken, {
        method: 'POST',
        body: parsedInput,
      }),
    );
  },

  async updateContact(
    accessToken: string,
    contactId: string,
    input: ContactUpdateInput,
  ): Promise<Contact> {
    const parsedInput = contactUpdateInputSchema.parse(input);
    return contactSchema.parse(
      await request(`contacts/${encodeURIComponent(contactId)}`, accessToken, {
        method: 'PATCH',
        body: parsedInput,
      }),
    );
  },

  async removeContact(accessToken: string, contactId: string): Promise<void> {
    await request(`contacts/${encodeURIComponent(contactId)}`, accessToken, {
      method: 'DELETE',
    });
  },
};
