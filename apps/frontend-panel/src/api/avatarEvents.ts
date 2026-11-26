// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const AVATAR_CHANGED_EVENT = 'staff-avatar-changed';

// Any photo change (own or someone else's) tells the topbar to re-read `/me`; the team list reloads itself.
export function notifyAvatarChanged(): void {
  window.dispatchEvent(new Event(AVATAR_CHANGED_EVENT));
}

export function onAvatarChanged(listener: () => void): () => void {
  window.addEventListener(AVATAR_CHANGED_EVENT, listener);
  return () => window.removeEventListener(AVATAR_CHANGED_EVENT, listener);
}
