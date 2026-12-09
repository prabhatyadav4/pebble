import {
  authSessionSchema,
  changePinInputSchema,
  loginInputSchema,
  publicUserSchema,
  registerInputSchema,
  setPinInputSchema,
  verifyPinInputSchema,
  type AuthSession,
  type ChangePinInput,
  type LoginInput,
  type PublicUser,
  type RegisterInput,
  type SetPinInput,
  type VerifyPinInput,
} from '@pebble/shared';
import { ZodError } from 'zod';

const apiBaseUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export class AuthApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'AuthApiError';
  }
}

async function request(
  path: string,
  options: { method: 'GET' | 'POST'; body?: unknown; accessToken?: string },
): Promise<unknown> {
  const response = await fetch(`${apiBaseUrl}/auth/${path}`, {
    method: options.method,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(options.accessToken
        ? { Authorization: `Bearer ${options.accessToken}` }
        : {}),
    },
    ...(options.body === undefined
      ? {}
      : { body: JSON.stringify(options.body) }),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    throw new AuthApiError(readErrorMessage(payload), response.status);
  }

  return payload;
}

function readErrorMessage(payload: unknown): string {
  if (typeof payload === 'object' && payload !== null && 'message' in payload) {
    const message = payload.message;
    if (typeof message === 'string') {
      return message;
    }
    if (Array.isArray(message)) {
      const firstMessage = message.find(
        (item): item is string => typeof item === 'string',
      );
      if (firstMessage) {
        return firstMessage;
      }
    }
  }
  return 'We could not complete that request. Please try again.';
}

export function authErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  if (error instanceof AuthApiError) {
    return error.message;
  }
  if (error instanceof ZodError) {
    if (error.issues[0]?.message) {
      return error.issues[0].message;
    }
  }
  if (error instanceof TypeError) {
    return 'The Pebble API could not be reached. Start the API and try again.';
  }
  return fallback;
}

let refreshPromise: Promise<AuthSession | null> | null = null;

export const authClient = {
  async register(input: RegisterInput): Promise<PublicUser> {
    const parsedInput = registerInputSchema.parse(input);
    return publicUserSchema.parse(
      await request('register', { method: 'POST', body: parsedInput }),
    );
  },

  async login(input: LoginInput): Promise<AuthSession> {
    const parsedInput = loginInputSchema.parse(input);
    return authSessionSchema.parse(
      await request('login', { method: 'POST', body: parsedInput }),
    );
  },

  refresh(): Promise<AuthSession | null> {
    if (!refreshPromise) {
      refreshPromise = request('refresh', { method: 'POST' })
        .then((payload) => authSessionSchema.parse(payload))
        .catch((error: unknown) => {
          if (error instanceof AuthApiError && error.status === 401) {
            return null;
          }
          throw error;
        })
        .finally(() => {
          refreshPromise = null;
        });
    }
    return refreshPromise;
  },

  async logout(): Promise<void> {
    await request('logout', { method: 'POST' });
  },

  async me(accessToken: string): Promise<PublicUser> {
    return publicUserSchema.parse(
      await request('me', { method: 'GET', accessToken }),
    );
  },

  async setPin(input: SetPinInput, accessToken: string): Promise<void> {
    const parsedInput = setPinInputSchema.parse(input);
    await request('pin', { method: 'POST', body: parsedInput, accessToken });
  },

  async changePin(input: ChangePinInput, accessToken: string): Promise<void> {
    const parsedInput = changePinInputSchema.parse(input);
    await request('pin/change', {
      method: 'POST',
      body: parsedInput,
      accessToken,
    });
  },

  async verifyPin(input: VerifyPinInput, accessToken: string): Promise<void> {
    const parsedInput = verifyPinInputSchema.parse(input);
    await request('pin/verify', {
      method: 'POST',
      body: parsedInput,
      accessToken,
    });
  },
};
