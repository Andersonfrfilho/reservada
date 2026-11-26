// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { login as loginRequest, logout as logoutRequest, restoreSession } from '@/api/authApi';
import { registerAuthHooks } from '@/api/http';
import type { StaffMe } from '@/api/types';

type AuthContextValue = {
  staff: StaffMe | undefined;
  isRestoring: boolean;
  signIn: (params: { email: string; password: string; rememberMe?: boolean }) => Promise<StaffMe>;
  signOut: () => Promise<void>;
  can: (permission: string) => boolean;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }): ReactNode {
  const [staff, setStaff] = useState<StaffMe | undefined>(undefined);
  const [isRestoring, setIsRestoring] = useState(true);

  useEffect(() => {
    registerAuthHooks({ onSessionLost: () => setStaff(undefined) });
    restoreSession()
      .then(setStaff)
      .finally(() => setIsRestoring(false));
  }, []);

  const signIn = useCallback(async (params: { email: string; password: string; rememberMe?: boolean }) => {
    const signedIn = await loginRequest(params);
    setStaff(signedIn);
    return signedIn;
  }, []);

  const signOut = useCallback(async () => {
    await logoutRequest();
    setStaff(undefined);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ staff, isRestoring, signIn, signOut, can: (permission) => staff?.permissions.includes(permission) ?? false }),
    [staff, isRestoring, signIn, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
