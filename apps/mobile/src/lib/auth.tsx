import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { ApiError, api, setSession, setUnauthorizedHandler } from './api';
import { storage } from './storage';
import { registerForPush, unregisterPush } from './push';

export interface Membership {
  societyId: string;
  societyName: string;
  societySlug: string;
  role: string;
  isExpired?: boolean;
}
export interface User {
  id: string;
  email: string;
  name: string | null;
  mobile: string | null;
  avatarUrl: string | null;
}

interface AuthState {
  ready: boolean;
  user: User | null;
  memberships: Membership[];
  society: Membership | null;
  signIn: (email: string, password: string) => Promise<void>;
  /** Use a session the server already issued (invite activation). */
  adoptSession: (session: { token: string; user: User; memberships: Membership[] }) => Promise<void>;
  signOut: () => Promise<void>;
  switchSociety: (id: string) => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);
const TOKEN = 'housive.token';
const SOCIETY = 'housive.society';
/** The last profile and memberships, so the app opens signed in even without a connection. */
const ME = 'housive.me';
/** Renew the session when it is older than this (the server issues year-long society sessions). */
const RENEW_AFTER_MS = 12 * 3600_000;

/** Reads the claims of a JWT without verifying it (the server verifies; this only decides when to renew). */
function claims(token: string): { iat?: number; kind?: string } {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(globalThis.atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), '=')));
  } catch {
    return {};
  }
}

/** Strips the "(Owner)" style suffix the seed data puts on names. */
export const cleanName = (n?: string | null) => (n || '').replace(/\s*\(.*\)$/, '').trim();

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [society, setSociety] = useState<Membership | null>(null);

  const reset = useCallback(async () => {
    setSession(null, null);
    setUser(null);
    setMemberships([]);
    setSociety(null);
    await storage.remove(TOKEN);
    await storage.remove(ME);
  }, []);

  const adopt = useCallback(async (token: string, me: { user: User; memberships: Membership[] }, preferred: string | null) => {
    const usable = me.memberships.filter((m) => !m.isExpired);
    const chosen = usable.find((m) => m.societyId === preferred) || usable[0] || null;
    if (!chosen) throw new Error('Your account is not linked to an active society yet. Please contact your society office.');
    setSession(token, chosen.societyId);
    setUser(me.user);
    setMemberships(usable);
    setSociety(chosen);
    await storage.set(TOKEN, token);
    await storage.set(SOCIETY, chosen.societyId);
    await storage.set(ME, JSON.stringify({ user: me.user, memberships: me.memberships }));
    registerForPush();
  }, []);

  /**
   * Keeps people signed in until they sign out: a society session is renewed in the background once it is a few
   * hours old. Guard PIN sessions are left alone; they end with the shift.
   */
  const renewing = useRef(false);
  const renew = useCallback(async () => {
    if (renewing.current) return;
    const token = await storage.get(TOKEN);
    if (!token) return;
    const c = claims(token);
    if (c.kind === 'guard' || (c.iat && Date.now() - c.iat * 1000 < RENEW_AFTER_MS)) return;
    renewing.current = true;
    try {
      const res = await api<{ token: string; user: User; memberships: Membership[] }>('/auth/refresh', { method: 'POST' });
      await adopt(res.token, res, await storage.get(SOCIETY));
    } catch {
      // Offline or a passing server error: keep the current session and try again next time. A 401 signs out via the handler.
    } finally {
      renewing.current = false;
    }
  }, [adopt]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      reset();
    });
    (async () => {
      try {
        const token = await storage.get(TOKEN);
        if (token) {
          setSession(token, null);
          try {
            const me = await api<{ user: User; memberships: Membership[] }>('/users/me');
            await adopt(token, me, await storage.get(SOCIETY));
            renew();
          } catch (e) {
            // Only a rejected session signs the person out. Without a connection, open with the last known profile.
            if (e instanceof ApiError && (e.status === 401 || e.status === 403)) throw e;
            const cached = await storage.get(ME);
            if (cached) await adopt(token, JSON.parse(cached), await storage.get(SOCIETY));
          }
        }
      } catch {
        await reset();
      } finally {
        setReady(true);
      }
    })();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') renew();
    });
    return () => sub.remove();
  }, [adopt, reset, renew]);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      user,
      memberships,
      society,
      signIn: async (email, password) => {
        setSession(null, null);
        const res = await api<{ token: string; user: User; memberships: Membership[] }>('/auth/login', { method: 'POST', body: { email: email.trim(), password } });
        await adopt(res.token, res, await storage.get(SOCIETY));
      },
      adoptSession: async (session) => {
        await adopt(session.token, session, await storage.get(SOCIETY));
      },
      signOut: async () => {
        await unregisterPush();
        await reset();
      },
      switchSociety: async (id) => {
        const m = memberships.find((x) => x.societyId === id);
        if (!m) return;
        const token = await storage.get(TOKEN);
        setSession(token, m.societyId);
        setSociety(m);
        await storage.set(SOCIETY, m.societyId);
      },
    }),
    [ready, user, memberships, society, adopt, reset],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}
