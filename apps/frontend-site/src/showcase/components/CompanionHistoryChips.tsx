// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useCompanionHistory } from '../../hooks/useCompanionHistory';
import { t } from '../../i18n/messages';
import { listHistoryChips } from '../../lib/companionHistoryFill';
import type { CompanionDraft } from '../../lib/companionDrafts';
import type { CompanionHistoryEntry } from '../../../../api/src/shared/booking/companionHistory';
import { PartyIcon } from './PartyIcon';

type CompanionHistoryChipsProps = {
  readonly idPrefix: string;
  readonly drafts: readonly CompanionDraft[];
  readonly onPick: (entry: CompanionHistoryEntry) => void;
};

// Quick fill: the people of the guest's earlier reservations, one tap to put each in the next free place of their group.
export function CompanionHistoryChips({ idPrefix, drafts, onPick }: CompanionHistoryChipsProps): ReactNode {
  const history = useCompanionHistory();
  const chips = listHistoryChips({ history, drafts });
  if (chips.length === 0) return null;
  return (
    <div className="history-chips">
      <span className="history-chips-title" id={`${idPrefix}HistoryTitle`}>{t('booking.companions.history.title')}</span>
      <div className="history-chips-list" role="group" aria-labelledby={`${idPrefix}HistoryTitle`}>
        {chips.map((entry) => (
          <button key={`${entry.ageGroup}:${entry.name}`} type="button" className="filter-pill history-chip" aria-label={t(entry.ageGroup === 'child' ? 'booking.companions.history.fillChild' : 'booking.companions.history.fillAdult', { name: entry.name })} onClick={() => onPick(entry)}>
            <PartyIcon kind={entry.ageGroup} />
            <span>{entry.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
