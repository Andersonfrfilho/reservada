// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { Fragment, type ReactNode } from 'react';

import type { MessageParams } from '../../../api/src/shared/i18n/formatMessage';

import { t } from './messages';

const NODE_TOKEN = /\[\[(\w+)\]\]/g;

// A sentence with elements inside (`Leia a [[link]].` + { link: <a/> }): the words stay translatable, the element keeps its markup.
export function tNodes(key: string, nodes: Readonly<Record<string, ReactNode>>, params?: MessageParams): ReactNode {
  const text = t(key, params);
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(NODE_TOKEN)) {
    const index = match.index;
    if (index > lastIndex) parts.push(text.slice(lastIndex, index));
    parts.push(<Fragment key={`${match[1]}-${index}`}>{nodes[match[1] ?? ''] ?? match[0]}</Fragment>);
    lastIndex = index + match[0].length;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}
