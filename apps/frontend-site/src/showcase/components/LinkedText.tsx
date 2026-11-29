// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { splitLinkedText } from '../linkedTextParts';

// Plain text where `[label](/#eventos)` becomes a link to a page of the site; an address that is not a site path keeps only its label.
export function LinkedText({ text }: { readonly text: string }): ReactNode {
  return <>{splitLinkedText(text).map((part, index) => (part.target === undefined ? part.text : <Link key={index} to={part.target}>{part.text}</Link>))}</>;
}
