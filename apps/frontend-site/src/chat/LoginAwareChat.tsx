// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useGuest } from '../context/GuestContext';
import { GuestChat } from './GuestChat';
import { SiteChat } from './SiteChat';

// The chat of every page follows the login: signed in, it is the conversation of the account (same history after a reload); signed out, a fresh anonymous visitor.
// While the session is being checked nothing is drawn, so a signed-in guest never flashes (or starts) an anonymous conversation first. The key remounts the widget on
// login and logout, so no history or identity of one stays on screen for the other.
export function LoginAwareChat(): ReactNode {
  const { isChecking, guest } = useGuest();
  if (isChecking) return null;
  return guest ? <GuestChat key={`guest-${guest.id}`} /> : <SiteChat key="visitor" />;
}
