import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {
  AuthSession,
  ChangePinInput,
  LoginInput,
  PublicUser,
  RegisterInput,
  SetPinInput,
  VerifyPinInput,
} from '@pebble/shared';
import { authClient, authErrorMessage } from '../api/auth-client';

type AuthContextValue = {
  user: PublicUser | null;
  accessToken: string | null;
  isLoading: boolean;
  error: string | null;
  clearError: () => void;
  register: (input: RegisterInput) => Promise<PublicUser>;
  login: (input: LoginInput) => Promise<PublicUser>;
  logout: () => Promise<void>;
  setPin: (input: SetPinInput) => Promise<void>;
  changePin: (input: ChangePinInput) => Promise<void>;
  verifyPin: (input: VerifyPinInput) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    authClient
      .refresh()
      .then((restoredSession) => {
        if (active) {
          setSession(restoredSession);
        }
      })
      .catch((restoreError: unknown) => {
        if (active) {
          setError(
            authErrorMessage(
              restoreError,
              'We could not restore your session. Please try again.',
            ),
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!session) {
      return;
    }

    let retryTimer: number | undefined;
    const refreshSilently = async () => {
      try {
        setSession(await authClient.refresh());
        setError(null);
      } catch {
        setError('We could not refresh your session. Retrying shortly.');
        retryTimer = window.setTimeout(() => void refreshSilently(), 30_000);
      }
    };
    const refreshTimer = window.setTimeout(
      () => void refreshSilently(),
      Math.max(0, (session.expiresIn - 60) * 1000),
    );

    return () => {
      window.clearTimeout(refreshTimer);
      if (retryTimer !== undefined) {
        window.clearTimeout(retryTimer);
      }
    };
  }, [session]);

  const clearError = useCallback(() => setError(null), []);

  const register = useCallback(async (input: RegisterInput) => {
    setError(null);
    return authClient.register(input);
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    setError(null);
    const nextSession = await authClient.login(input);
    setSession(nextSession);
    return nextSession.user;
  }, []);

  const logout = useCallback(async () => {
    setError(null);
    try {
      await authClient.logout();
    } catch (logoutError) {
      setError(authErrorMessage(logoutError, 'We could not sign you out.'));
      throw logoutError;
    } finally {
      setSession(null);
    }
  }, []);

  const setPin = useCallback(
    async (input: SetPinInput) => {
      if (!session) {
        throw new Error('Please sign in to set a transaction PIN.');
      }
      await authClient.setPin(input, session.accessToken);
      setSession((current) =>
        current
          ? { ...current, user: { ...current.user, hasPin: true } }
          : current,
      );
    },
    [session],
  );

  const changePin = useCallback(
    async (input: ChangePinInput) => {
      if (!session) {
        throw new Error('Please sign in to change your transaction PIN.');
      }
      await authClient.changePin(input, session.accessToken);
    },
    [session],
  );

  const verifyPin = useCallback(
    async (input: VerifyPinInput) => {
      if (!session) {
        throw new Error('Please sign in to verify your transaction PIN.');
      }
      await authClient.verifyPin(input, session.accessToken);
    },
    [session],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      accessToken: session?.accessToken ?? null,
      isLoading,
      error,
      clearError,
      register,
      login,
      logout,
      setPin,
      changePin,
      verifyPin,
    }),
    [
      session,
      isLoading,
      error,
      clearError,
      register,
      login,
      logout,
      setPin,
      changePin,
      verifyPin,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const auth = useContext(AuthContext);
  if (!auth) {
    throw new Error('useAuth must be used within AuthProvider.');
  }
  return auth;
}
