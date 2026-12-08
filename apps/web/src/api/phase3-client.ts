import type {
  Contact,
  ContactUpdateInput,
  LedgerTransactionType,
  PebbleNotification,
  PaymentRequest,
  Profile,
  TransactionPage,
  TransferResult,
} from '@pebble/shared';
import { contactsClient } from './contacts-client';
import { notificationsClient } from './notifications-client';
import { paymentsClient } from './payments-client';
import { profileClient } from './profile-client';
import { getTransactions } from './transactions-client';

type Phase3Client = {
  getProfile(accessToken: string): Promise<Profile>;
  getReceiveLink(accessToken: string): Promise<string>;
  updateProfile(
    accessToken: string,
    input: { displayName?: string; avatar?: string | null },
  ): Promise<Profile>;
  searchUsers(accessToken: string, username: string): Promise<Profile[]>;
  getUserByPublicId(accessToken: string, publicId: string): Promise<Profile>;
  listContacts(accessToken: string): Promise<Contact[]>;
  addContact(
    accessToken: string,
    input: {
      toUserId?: string;
      publicId?: string;
      nickname?: string;
    },
  ): Promise<Contact>;
  updateContact(
    accessToken: string,
    contactId: string,
    input: ContactUpdateInput,
  ): Promise<Contact>;
  removeContact(accessToken: string, contactId: string): Promise<void>;
  sendTransfer(
    accessToken: string,
    input: {
      toUserId?: string;
      publicId?: string;
      amount: string;
      note?: string;
      pin: string;
    },
    idempotencyKey?: string,
  ): Promise<TransferResult>;
  createPaymentRequest(
    accessToken: string,
    input: {
      toUserId?: string;
      publicId?: string;
      amount: string;
      note?: string;
    },
    idempotencyKey?: string,
  ): Promise<PaymentRequest>;
  listPaymentRequests(
    accessToken: string,
    direction?: 'INCOMING' | 'OUTGOING',
  ): Promise<PaymentRequest[]>;
  acceptPaymentRequest(
    accessToken: string,
    requestId: string,
    pin: string,
    idempotencyKey?: string,
  ): Promise<PaymentRequest>;
  declinePaymentRequest(
    accessToken: string,
    requestId: string,
  ): Promise<PaymentRequest>;
  getTransactions(
    accessToken: string,
    input?: {
      cursor?: string;
      limit?: number;
      type?: LedgerTransactionType;
      status?: 'COMPLETED';
      from?: string;
      to?: string;
      counterparty?: string;
    },
  ): Promise<TransactionPage>;
  listNotifications(accessToken: string): Promise<PebbleNotification[]>;
  markNotificationRead(
    accessToken: string,
    notificationId: string,
  ): Promise<void>;
};

export const phase3Client: Phase3Client = {
  ...profileClient,
  ...contactsClient,
  ...paymentsClient,
  getTransactions,
  listNotifications: notificationsClient.list,
  markNotificationRead: notificationsClient.markRead,
};

export { PebbleApiError } from './phase3-http';
