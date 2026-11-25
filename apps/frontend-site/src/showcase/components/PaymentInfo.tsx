// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { PAYMENT_METHODS, PIX_TERMS } from '../paymentMethods.constant';
import { Icon } from './Icon';

const PENDING_TITLE = 'Forma de pagamento ainda não confirmada pelo sítio';
const OTHER_METHODS = PAYMENT_METHODS.filter((method) => method.id !== 'pix');

function PendingBadge({ isConfirmed }: { readonly isConfirmed: boolean }): ReactNode {
  return isConfirmed ? null : <span className="pending-badge" title={PENDING_TITLE}>a confirmar</span>;
}

// docs/preview/assets/payment-info.js, full (landing) and compact (detail) variants.
export function PaymentInfo({ variant }: { readonly variant: 'full' | 'compact' }): ReactNode {
  if (variant === 'compact') {
    return (
      <div className="pay-compact">
        <h3><Icon name="wallet" />Formas de pagamento</h3>
        <ul>
          {PAYMENT_METHODS.map((method) => <li key={method.id}><Icon name={method.icon} /><span>{method.label}</span><PendingBadge isConfirmed={method.isConfirmed} /></li>)}
        </ul>
        <p><Icon name="qr" />Pix: sinal de 30% a 50% garante a data; saldo até 7 dias úteis antes.</p>
      </div>
    );
  }
  return (
    <div className="pay-info">
      <article className="pay-pix">
        <h3><Icon name="qr" />Pix<span className="confirmed-badge"><Icon name="check" />confirmado</span></h3>
        <ul className="pay-terms">{PIX_TERMS.map((term) => <li key={term.label}><Icon name={term.icon} /><span>{term.label}</span></li>)}</ul>
      </article>
      <article className="pay-others">
        <h3><Icon name="wallet" />Outras formas</h3>
        <ul className="pay-methods">
          {OTHER_METHODS.map((method) => (
            <li key={method.id}>
              <span className="pay-method-icon"><Icon name={method.icon} /></span>
              <span className="pay-method-text"><strong>{method.label}<PendingBadge isConfirmed={method.isConfirmed} /></strong><small>{method.hint}</small></span>
            </li>
          ))}
        </ul>
      </article>
    </div>
  );
}
