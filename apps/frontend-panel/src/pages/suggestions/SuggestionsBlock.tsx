// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { updateReservation } from '@/api/reservationsApi';
import { errorMessage } from '@/api/http';
import { listReservationSuggestions, type StaffSuggestion } from '@/api/suggestionsApi';
import { useResource } from '@/hooks/useResource';
import { SUGGESTION_ACTION } from '@/lib/suggestions';
import { Chip } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

import '@/styles/suggestions.css';

type SuggestionsBlockProps = { reservationId: string; chosenAddonIds: readonly string[]; onChanged: () => void };

function SuggestionItem({ suggestion, isBusy, onAdd }: { suggestion: StaffSuggestion; isBusy: boolean; onAdd: (addonId: string) => void }): ReactNode {
  const { addon, coupon } = suggestion;
  return (
    <li className="suggestion-item">
      <div className="suggestion-main">
        <strong>{addon?.name ?? coupon?.title ?? 'Anotação para a equipe'}</strong>
        {addon ? <small className="muted">Opcional · {addon.priceLabel}</small> : null}
        {coupon ? <small className="muted">Cupom · {coupon.discountLabel}{coupon.code ? ` · código ${coupon.code}` : ''}</small> : null}
        {suggestion.note ? <p>{suggestion.note}</p> : null}
        <small className="suggestion-reason">{suggestion.ruleName}{suggestion.reasons.length > 0 ? ` — ${suggestion.reasons.join(' · ')}` : ''}</small>
      </div>
      {addon && addon.isChosen ? <Chip tone="green">Já no pedido</Chip> : null}
      {addon && !addon.isChosen && !addon.isApplicable ? <small className="muted">Não vale para esta reserva (ocasião ou pacote)</small> : null}
      {addon && !addon.isChosen && addon.isApplicable ? (
        <button type="button" className="btn btn-secondary btn-small" aria-busy={isBusy} disabled={isBusy} onClick={() => onAdd(addon.id)}><Icon name="plus" />Adicionar ao pedido</button>
      ) : null}
    </li>
  );
}

// "Sugestões para este hóspede": the owner's rules that match this reservation, each with the reason (staff only: ages and signs never reach the guest).
export function SuggestionsBlock({ reservationId, chosenAddonIds, onChanged }: SuggestionsBlockProps): ReactNode {
  const toast = useToast();
  const resource = useResource(() => listReservationSuggestions(reservationId), [reservationId, chosenAddonIds.join(',')]);
  const [isBusy, setIsBusy] = useState(false);
  const suggestions = resource.data ?? [];
  if (suggestions.length === 0) return null;

  async function handleAdd(addonId: string): Promise<void> {
    setIsBusy(true);
    try {
      await updateReservation(reservationId, { addonIds: [...chosenAddonIds, addonId] });
      toast.success('Opcional adicionado. Confirme o valor com o hóspede.');
      onChanged();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <section className="detail-section" aria-label="Sugestões para este hóspede">
      <div className="section-head"><h3>Sugestões para este hóspede</h3><Chip tone="teal">{suggestions.length}</Chip></div>
      <ul className="suggestion-list">
        {suggestions.map((suggestion) => (
          <SuggestionItem key={suggestion.ruleId} suggestion={suggestion} isBusy={isBusy} onAdd={(addonId) => void handleAdd(addonId)} />
        ))}
      </ul>
      <small className="muted">Só a equipe vê. {suggestions.some((item) => item.actionKind === SUGGESTION_ACTION.COUPON) ? 'Cupom: passe o código ao hóspede.' : ''}</small>
    </section>
  );
}
