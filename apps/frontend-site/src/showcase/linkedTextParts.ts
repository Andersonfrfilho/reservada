// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const LINK_PATTERN = /\[([^\]]+)\]\(([^)\s]+)\)/g;

export type LinkedTextPart = { readonly text: string; readonly target?: string };

// `[label](/path)` pieces; only the bracketed label is the link, the words around it stay plain text. A target that is not a site path keeps only its label.
export function splitLinkedText(text: string): readonly LinkedTextPart[] {
  const parts: LinkedTextPart[] = [];
  let cursor = 0;
  for (const match of text.matchAll(LINK_PATTERN)) {
    const [whole = '', label = '', target = ''] = match;
    const start = match.index ?? 0;
    if (start > cursor) parts.push({ text: text.slice(cursor, start) });
    parts.push(target.startsWith('/') ? { text: label, target } : { text: label });
    cursor = start + whole.length;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor) });
  return parts;
}
