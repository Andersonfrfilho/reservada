// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

const LINK_PATTERN = /\[([^\]]+)\]\(([^)\s]+)\)/g;

// Plain text where `[label](/#eventos)` becomes a link to a page of the site; an address that is not a site path keeps only its label.
export function LinkedText({ text }: { readonly text: string }): ReactNode {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const match of text.matchAll(LINK_PATTERN)) {
    const [whole = '', label = '', target = ''] = match;
    const start = match.index ?? 0;
    if (start > cursor) parts.push(text.slice(cursor, start));
    parts.push(target.startsWith('/') ? <Link key={start} to={target}>{label}</Link> : label);
    cursor = start + whole.length;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}
