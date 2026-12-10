// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { publicApi } from '../api/publicApi';
import { SiteChat } from './SiteChat';

// The guest-area chat: the account opens (or reopens) its own conversation, so the history follows the guest and the team sees who it is.
export function GuestChat(): ReactNode {
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);

  useEffect(() => {
    let isActive = true;
    publicApi.startGuestChat().then((started) => { if (isActive) setSessionId(started.sessionId); }).catch(() => { if (isActive) setSessionId(undefined); });
    return () => { isActive = false; };
  }, []);

  return sessionId ? <SiteChat sessionId={sessionId} /> : null;
}
