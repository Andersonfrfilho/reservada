// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

const TONE_COUNT = 5;
const MAXIMUM_INITIALS = 2;

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  return words.slice(0, MAXIMUM_INITIALS).map((word) => word.charAt(0).toUpperCase()).join('');
}

// The same name always gets the same palette tone, so a person is recognised at a glance in the list and in the record.
function toneOf(name: string): number {
  let hash = 0;
  for (const character of name) hash = (hash * 31 + character.charCodeAt(0)) % 997;
  return hash % TONE_COUNT;
}

type CustomerAvatarProps = { readonly name: string; readonly isLarge?: boolean };

export function CustomerAvatar({ name, isLarge = false }: CustomerAvatarProps): ReactNode {
  return <span className={`customer-avatar customer-avatar-tone-${toneOf(name)}${isLarge ? ' customer-avatar-large' : ''}`} role="img" aria-label={`Iniciais de ${name}`}>{initialsOf(name)}</span>;
}
