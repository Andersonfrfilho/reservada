// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { getDisputeEvidenceLink } from '@/api/securityDepositApi';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';
import { Tooltip } from '@/ui/Tooltip';

// The owner's answer to a card dispute: opens the printable dossier (reservation, who booked, the term accepted before paying, payments, history) in a new tab,
// to save as PDF and send to Stripe. The tab is opened at the click (no popup blocker) and pointed at the signed link once it exists.
export function DisputeEvidenceButton({ reservationId }: { readonly reservationId: string }): ReactNode {
  const toast = useToast();
  const [isOpening, setIsOpening] = useState(false);

  async function handleOpen(): Promise<void> {
    const tab = window.open('about:blank', '_blank');
    setIsOpening(true);
    try {
      const url = await getDisputeEvidenceLink(reservationId);
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else window.location.assign(url);
    } catch (caught) {
      tab?.close();
      toast.error(errorMessage(caught));
    } finally {
      setIsOpening(false);
    }
  }

  return (
    <Tooltip isWide text="Abre um documento com a reserva, o termo aceito antes do pagamento, os pagamentos e o histórico. Salve em PDF (Imprimir > Salvar como PDF) e envie na defesa da contestação na Stripe.">
      <button type="button" className="btn btn-secondary dispute-evidence-button" aria-busy={isOpening} disabled={isOpening} onClick={() => void handleOpen()}>
        <Icon name="file" />{isOpening ? 'Gerando…' : 'Dossiê de contestação'}
      </button>
    </Tooltip>
  );
}
