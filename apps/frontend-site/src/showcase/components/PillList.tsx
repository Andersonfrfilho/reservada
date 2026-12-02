// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { t } from '../../i18n/messages';
import type { OfferItem } from '../offer.types';
import { splitPills } from '../pillSplit';
import { Chip } from './Chip';

type PillListProps = { readonly pills: readonly OfferItem[]; readonly maxVisible?: number; readonly maxLines?: number };

function countRows(list: HTMLElement): number {
  return new Set(Array.from(list.children).map((child) => (child as HTMLElement).offsetTop)).size;
}

// Pills wrap onto at most `maxLines` lines: while the wrapped list is taller, one more pill moves into the "+N" tooltip.
export function PillList({ pills, maxVisible = pills.length, maxLines = 2 }: PillListProps): ReactNode {
  const listRef = useRef<HTMLUListElement>(null);
  const [visibleCount, setVisibleCount] = useState(maxVisible);
  const { visible, hiddenCount, hiddenSummary } = splitPills(pills, visibleCount);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list === null || visibleCount <= 1) return;
    if (countRows(list) > maxLines) setVisibleCount(visibleCount - 1);
  });

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list === null || typeof ResizeObserver === 'undefined') return undefined;
    let lastWidth = list.clientWidth;
    const observer = new ResizeObserver(() => {
      if (list.clientWidth === lastWidth) return;
      lastWidth = list.clientWidth;
      setVisibleCount(maxVisible);
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [maxVisible]);

  return (
    <ul className={hiddenCount > 0 ? 'pill-list has-more' : 'pill-list'} ref={listRef}>
      {visible.map((pill) => (
        <Chip key={`${pill.icon}-${pill.label}`} item={pill} />
      ))}
      {hiddenCount > 0 && (
        <li className="pill-more" data-tip={hiddenSummary} aria-label={t('offers.pillList.more', { count: hiddenCount, summary: hiddenSummary })}>+{hiddenCount}</li>
      )}
    </ul>
  );
}
