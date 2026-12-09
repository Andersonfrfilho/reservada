// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useSitePresentation } from '../../context/SiteContext';
import { todayIso } from '../../lib/format';
import { upcomingSeasonHighlights } from '../../../../api/src/shared/booking/seasonHighlights';
import { useStayCalendar } from '../hooks/useStayCalendar';
import { RevealHeight } from '../../components/RevealHeight';
import { Icon } from './Icon';

// The notice (and optional campaign line) of the season that is running or about to start, under the stay notice; nothing when there is none.
export function SeasonHighlights({ packageId }: { readonly packageId?: string | undefined }): ReactNode {
  const calendar = useStayCalendar();
  const { stay } = useSitePresentation();
  const highlights = upcomingSeasonHighlights({ seasons: calendar.seasons, today: todayIso(), leadDays: stay.seasonNoticeDays, packageId });
  if (highlights.length === 0) return null;
  return (
    <RevealHeight>
      {highlights.map((highlight) => (
        <p key={highlight.seasonId} className="availability-notice season-highlight">
          <Icon name="sparkles" />
          <span>
            <strong>{highlight.name}</strong>
            {highlight.notice !== '' && <> · {highlight.notice}</>}
            {highlight.campaignLine !== '' && <em className="season-campaign"> {highlight.campaignLine}</em>}
          </span>
        </p>
      ))}
    </RevealHeight>
  );
}
