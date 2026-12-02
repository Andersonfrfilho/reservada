// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import type { PublicPost } from '@adatechnology/content-contracts';
import { useContentText } from '@adatechnology/content-ui';

const REFERENCE_MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function formatReferenceMonth(params: { readonly referenceMonth: string | null; readonly locale: string }): string {
  const match = REFERENCE_MONTH_PATTERN.exec(params.referenceMonth ?? '');
  if (!match) return '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  return new Intl.DateTimeFormat(params.locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
}

// "Hóspede · por Maria S. · Estadia em março de 2026": display name and stay month only, never contact data.
export function GuestByline({ author }: { readonly author: NonNullable<PublicPost['communityAuthor']> }): ReactNode {
  const { messages, locale, format } = useContentText();
  const month = formatReferenceMonth({ referenceMonth: author.referenceMonth, locale });
  return (
    <span className="news-byline">
      <span className="news-guest-badge">{messages.communityBadge}</span>
      <span>{format('byCommunityAuthor', { name: author.displayName })}</span>
      {month !== '' && <span>{format('stayMonth', { month })}</span>}
    </span>
  );
}
