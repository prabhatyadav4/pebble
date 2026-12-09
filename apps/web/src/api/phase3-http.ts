const apiBaseUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export class PebbleApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'PebbleApiError';
  }
}

export async function request(
  path: string,
  accessToken: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    idempotencyKey?: string;
  } = {},
): Promise<unknown> {
  const response = await fetch(`${apiBaseUrl}/${path}`, {
    method: options.method ?? 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
      ...(options.body === undefined
        ? {}
        : { 'Content-Type': 'application/json' }),
      ...(options.idempotencyKey
        ? { 'Idempotency-Key': options.idempotencyKey }
        : {}),
    },
    ...(options.body === undefined
      ? {}
      : { body: JSON.stringify(options.body) }),
  });
  const payload: unknown =
    response.status === 204 ? null : await response.json();
  if (!response.ok) {
    throw new PebbleApiError(readErrorMessage(payload), response.status);
  }
  return payload;
}

export async function requestPublic(path: string): Promise<unknown> {
  const response = await fetch(`${apiBaseUrl}/${path}`, {
    headers: { Accept: 'application/json' },
  });
  const payload: unknown =
    response.status === 204 ? null : await response.json();
  if (!response.ok) {
    throw new PebbleApiError(readErrorMessage(payload), response.status);
  }
  return payload;
}

export async function uploadFile(
  path: string,
  accessToken: string,
  file: File,
): Promise<unknown> {
  const formData = new FormData();
  formData.append('file', file);
  const response = await fetch(`${apiBaseUrl}/${path}`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: formData,
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    throw new PebbleApiError(readErrorMessage(payload), response.status);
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
      const first = message.find(
        (item): item is string => typeof item === 'string',
      );
      if (first) {
        return first;
      }
    }
  }
  return 'We could not complete that request. Please try again.';
}

export function createIdempotencyKey(): string {
  return crypto.randomUUID();
}

export function parseArray<T>(
  value: unknown,
  parseItem: (item: unknown) => T,
): T[] {
  if (!Array.isArray(value)) {
    throw new Error('The API returned an invalid list.');
  }
  return value.map(parseItem);
}
