'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, applyAuth, ApiError, dropLocalSession, refreshSession, setAuthListener, settleSignOut, signOut, type AuthResult, type RevocationOutcome } from './api';

type Status = 'loading' | 'authenticated' | 'anonymous' | 'error';

interface Session {
  status: Status;
  token: string;
  user: AuthResult['user'] | null;
  name: string;
  login: (identifier: string, password: string) => Promise<AuthResult>;
  register: (body: Record<string, unknown>) => Promise<AuthResult>;
  /** Ends the local session at once; the promise resolves as soon as that has happened. */
  logout: () => Promise<void>;
  /** True after an explicit sign-out in this tab until the next sign-in; revocation is what the server confirmed. */
  loggedOut: boolean;
  revocation: RevocationOutcome | 'pending' | null;
  saveProfile: (patch: Record<string, unknown>) => Promise<void>;
  retry: () => void;
}

type Names = { firstName?: string | null; lastName?: string | null; displayName?: string | null };
const fullName = (p: Names) => p.displayName || [p.firstName, p.lastName].filter(Boolean).join(' ');

const SessionContext = createContext<Session | null>(null);
// Remembers only that a session may exist, so public visitors do not trigger a refresh call.
const HINT = 'edu.session';

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Status>('loading');
  const [auth, setAuth] = useState<AuthResult | null>(null);
  const [loggedOut, setLoggedOut] = useState(false);
  const [revocation, setRevocation] = useState<RevocationOutcome | 'pending' | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const restore = useCallback(() => {
    setStatus('loading');
    refreshSession().catch((e: unknown) => {
      setStatus(e instanceof ApiError ? 'error' : 'anonymous');
    });
  }, []);

  useEffect(() => {
    setAuthListener((result) => {
      clearTimeout(timer.current);
      setAuth(result);
      setStatus(result ? 'authenticated' : 'anonymous');
      if (result) {
        setLoggedOut(false);
        localStorage.setItem(HINT, '1');
        // Existing components receive the token as a prop, so renew it before it expires.
        const delay = Math.max(30, result.expiresInSeconds - 60) * 1000;
        timer.current = setTimeout(() => void refreshSession().catch(() => {}), delay);
      } else {
        localStorage.removeItem(HINT);
        queryClient.clear();
      }
    });
    if (localStorage.getItem(HINT)) restore();
    else setStatus('anonymous');
    // Another tab signed out: the shared hint was removed, so this tab ends its own session too (no server call).
    const follow = (event: StorageEvent) => {
      if (event.key === HINT && event.newValue === null) dropLocalSession();
    };
    window.addEventListener('storage', follow);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener('storage', follow);
    };
  }, [queryClient, restore]);

  const userId = auth?.user.id;
  // Under the same key pages use for their own details, so one request serves both.
  const account = useQuery({
    queryKey: [userId, '/users/me/profile'],
    queryFn: ({ signal }) => api<{ profile: Names | null }>('/users/me/profile', { signal }),
    enabled: !!userId,
  });
  const name = fullName(account.data?.profile ?? {});

  const saveProfile = async (patch: Record<string, unknown>) => {
    await api<Names>('/users/me/profile', { method: 'PUT', body: JSON.stringify(patch) });
    await queryClient.invalidateQueries();
  };

  const authenticate = useCallback(
    async (path: string, body: unknown) => {
      queryClient.clear();
      // A sign-out still reaching the server must finish first, or its cookie-clearing reply could wipe this sign-in.
      await settleSignOut();
      const result = await api<AuthResult>(path, { method: 'POST', body: JSON.stringify(body) });
      applyAuth(result);
      return result;
    },
    [queryClient],
  );

  const value: Session = {
    status,
    token: auth?.accessToken ?? '',
    user: auth?.user ?? null,
    name: name || auth?.user.email || auth?.user.mobileNumber || '',
    login: (identifier, password) => authenticate('/identity/login', { identifier, password }),
    register: (body) => authenticate('/identity/register', body),
    logout: () => {
      // Local state ends inside signOut(), before anything else runs; the server part continues in the background.
      setLoggedOut(true);
      setRevocation('pending');
      void signOut().then(setRevocation);
      return Promise.resolve();
    },
    loggedOut,
    revocation,
    saveProfile,
    retry: restore,
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
