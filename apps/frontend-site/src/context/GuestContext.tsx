// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { publicApi, type LoginGuestBody, type PasswordSetupBody, type RegisterGuestBody } from '../api/publicApi';
import type { GuestMe } from '../api/types';
import { clearGuestSession, markGuestSession, readGuestSessionHint } from '../lib/guestSessionHint';

type GuestSession = {
  readonly isChecking: boolean;
  readonly guest: GuestMe | undefined;
  readonly login: (body: LoginGuestBody) => Promise<void>;
  readonly register: (body: RegisterGuestBody) => Promise<void>;
  readonly setupPassword: (body: PasswordSetupBody) => Promise<void>;
  readonly refresh: () => Promise<void>;
  readonly logout: () => Promise<void>;
};

const GuestContext = createContext<GuestSession | undefined>(undefined);

// The sign-in answers lack the account flags that only GET /guests/me carries (e.g. whether the Google Calendar card exists), and the card is decided on the first render: read them now.
async function withAccountFlags(signedIn: GuestMe): Promise<GuestMe> {
  try {
    return await publicApi.fetchGuest();
  } catch {
    return signedIn;
  }
}

export function GuestProvider({ children }: { children: ReactNode }): ReactNode {
  const [isChecking, setIsChecking] = useState(true);
  const [guest, setGuest] = useState<GuestMe | undefined>(undefined);

  useEffect(() => {
    let isActive = true;
    if (!readGuestSessionHint()) {
      setIsChecking(false);
      return undefined;
    }
    publicApi
      .fetchGuest()
      .then((me) => {
        if (isActive) setGuest(me);
      })
      .catch(() => clearGuestSession())
      .finally(() => {
        if (isActive) setIsChecking(false);
      });
    return () => {
      isActive = false;
    };
  }, []);

  const login = useCallback(async (body: LoginGuestBody): Promise<void> => {
    setGuest(await withAccountFlags(await publicApi.loginGuest(body)));
    markGuestSession();
  }, []);
  const register = useCallback(async (body: RegisterGuestBody): Promise<void> => {
    setGuest(await withAccountFlags(await publicApi.registerGuest(body)));
    markGuestSession();
  }, []);
  const setupPassword = useCallback(async (body: PasswordSetupBody): Promise<void> => {
    setGuest(await withAccountFlags(await publicApi.setupGuestPassword(body)));
    markGuestSession();
  }, []);
  const refresh = useCallback(async (): Promise<void> => {
    setGuest(await publicApi.fetchGuest());
    markGuestSession();
  }, []);
  const logout = useCallback(async (): Promise<void> => {
    await publicApi.logoutGuest();
    clearGuestSession();
    setGuest(undefined);
  }, []);

  const value = useMemo(
    () => ({ isChecking, guest, login, register, setupPassword, refresh, logout }),
    [isChecking, guest, login, register, setupPassword, refresh, logout],
  );
  return <GuestContext.Provider value={value}>{children}</GuestContext.Provider>;
}

export function useGuest(): GuestSession {
  const session = useContext(GuestContext);
  if (session === undefined) throw new Error('useGuest must be used inside GuestProvider');
  return session;
}
