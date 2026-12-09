import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { ForgotPasswordPage } from './ForgotPasswordPage';
import { LoginPage } from './LoginPage';
import { ProfilePage } from './ProfilePage';
import { RegisterPage } from './RegisterPage';

const user = {
  id: 'user-id',
  publicId: 'public-profile-id',
  email: 'tester@example.com',
  username: 'pebble_tester',
  displayName: 'Pebble Tester',
  avatar: null,
  role: 'USER',
  status: 'ACTIVE',
  createdAt: '2026-12-09T10:00:00.000Z',
  hasPin: true,
} as const;

function response(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), { status });
}

function renderAuthRoute(
  path: '/login' | '/register' | '/forgot-password' | '/profile',
) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<LoginPage />} path="/login" />
          <Route element={<RegisterPage />} path="/register" />
          <Route element={<ForgotPasswordPage />} path="/forgot-password" />
          <Route element={<ProfilePage />} path="/profile" />
          <Route element={<h1>Wallet ready</h1>} path="/wallet" />
          <Route element={<h1>PIN setup</h1>} path="/set-pin" />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe('authentication screens', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(['/login', '/register'] as const)(
    'shows and hides the password on %s',
    (path) => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(response({ message: 'Not signed in' }, 401)),
      );
      renderAuthRoute(path);

      const password = screen.getByLabelText('Password');
      expect(password).toHaveAttribute('type', 'password');
      fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
      expect(password).toHaveAttribute('type', 'text');
      fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
      expect(password).toHaveAttribute('type', 'password');
    },
  );

  it('accepts a six-character registration password', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response({ message: 'Not signed in' }, 401))
      .mockResolvedValueOnce(response(user, 201));
    vi.stubGlobal('fetch', fetchMock);
    renderAuthRoute('/register');

    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: user.email },
    });
    fireEvent.change(screen.getByLabelText('Username'), {
      target: { value: user.username },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'abc123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Account created. You can sign in now.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('creates an account and offers the sign-in flow', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response({ message: 'Not signed in' }, 401))
      .mockResolvedValueOnce(response(user, 201));
    vi.stubGlobal('fetch', fetchMock);
    renderAuthRoute('/register');

    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: user.email },
    });
    fireEvent.change(screen.getByLabelText('Username'), {
      target: { value: user.username },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'long-enough-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Account created. You can sign in now.',
    );
    expect(
      screen.getByRole('heading', { name: 'Welcome back' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Create an account' }),
    ).toHaveAttribute('href', '/register');
  });

  it('signs in and opens the wallet for a user with a PIN', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response({ message: 'Not signed in' }, 401))
      .mockResolvedValueOnce(
        response({ accessToken: 'access-token', expiresIn: 900, user }, 200),
      );
    vi.stubGlobal('fetch', fetchMock);
    renderAuthRoute('/login');

    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: user.email },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'long-enough-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Wallet ready' }),
      ).toBeInTheDocument();
    });
  });

  it('explains that password reset is unavailable without sending a request', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(response({ message: 'Not signed in' }, 401));
    vi.stubGlobal('fetch', fetchMock);
    renderAuthRoute('/login');

    fireEvent.click(screen.getByRole('link', { name: 'Forgot password?' }));
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: user.email },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Request reset link' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'No reset email was sent.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows profile services and signs out', async () => {
    const session = { accessToken: 'access-token', expiresIn: 900, user };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response(session, 200))
      .mockResolvedValueOnce(response({ success: true }, 200));
    vi.stubGlobal('fetch', fetchMock);
    renderAuthRoute('/profile');

    expect(await screen.findByText(user.email)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Change transaction PIN' }),
    ).toHaveAttribute('href', '/set-pin');
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Welcome back' }),
      ).toBeInTheDocument();
    });
  });
});
