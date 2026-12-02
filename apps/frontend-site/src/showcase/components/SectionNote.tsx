// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { Icon } from './Icon';

type SectionNoteProps = { readonly text: string | undefined };

// A short note opening or closing a menu section (sides included with the dish, extra sides); nothing without text.
export function SectionNote({ text }: SectionNoteProps): ReactNode {
  if (text === undefined || text === '') return null;
  return <p className="menu-section-note"><Icon name="utensils" /><span>{text}</span></p>;
}
