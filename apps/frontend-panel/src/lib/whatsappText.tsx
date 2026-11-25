// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

const MARKUP_PATTERN = /(\*[^*\n]+\*|_[^_\n]+_)/g;

function renderLine(line: string, lineKey: number): ReactNode[] {
  return line.split(MARKUP_PATTERN).map((part, index) => {
    const key = `${lineKey}-${index}`;
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) return <strong key={key}>{part.slice(1, -1)}</strong>;
    if (part.length > 2 && part.startsWith('_') && part.endsWith('_')) return <em key={key}>{part.slice(1, -1)}</em>;
    return part;
  });
}

export function renderWhatsappText(text: string): ReactNode {
  const lines = text.split('\n');
  return lines.map((line, index) => (
    <span key={index}>
      {renderLine(line, index)}
      {index < lines.length - 1 ? <br /> : null}
    </span>
  ));
}
