// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { ReservationPaymentView } from '@/api/reservationsApi';
import { CHARGE_PURPOSE_LABEL } from '@/lib/paymentLabels';
import { useToast } from '@/ui/Toast';

type StripeReferencesProps = { readonly stripe: NonNullable<ReservationPaymentView['stripe']> };

// Team only: the Stripe id of each charge, copyable, and the link that opens it in Stripe's dashboard (test or live, as the connection is).
export function StripeReferences({ stripe }: StripeReferencesProps): ReactNode {
  const toast = useToast();
  const references = stripe.references.filter((reference) => reference.paymentId !== null);
  if (references.length === 0) return null;
  async function handleCopy(value: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      toast.success('Referência copiada.');
    } catch {
      toast.error('Não foi possível copiar.');
    }
  }
  return (
    <div className="stripe-references">
      <h4>Referências na Stripe{stripe.environment === 'test' ? ' (modo de teste)' : ''}</h4>
      <ul>
        {references.map((reference) => (
          <li key={reference.chargeId}>
            <span>{CHARGE_PURPOSE_LABEL[reference.purpose] ?? reference.purpose}</span>{' '}
            <code>{reference.paymentId}</code>{' '}
            <button type="button" className="btn btn-secondary" onClick={() => void handleCopy(reference.paymentId ?? '')}>Copiar</button>
            {reference.dashboardUrl ? <> · <a href={reference.dashboardUrl} target="_blank" rel="noreferrer noopener">Ver na Stripe</a></> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
