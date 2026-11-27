// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { formatBrl } from '../buildOffers';
import { Icon } from './Icon';
import type { TableBookingStep } from './TableBookingProgress';

type TableBookingFooterProps = {
  readonly step: TableBookingStep;
  readonly totalCents: number;
  readonly hasDishes: boolean;
  readonly isSubmitting: boolean;
  readonly onBack: () => void;
  readonly onNext: () => void;
};

const NEXT_LABEL = { table: 'Continuar', dishes: 'Revisar pedido', review: 'Confirmar reserva' } as const;

export function TableBookingFooter({ step, totalCents, hasDishes, isSubmitting, onBack, onNext }: TableBookingFooterProps): ReactNode {
  const isReview = step === 'review';
  return (
    <footer className={`order-footer is-${step}`}>
      <div className="order-footer-row">
        {step !== 'table' && <button type="button" className="btn btn-ghost" onClick={onBack}><Icon name="arrow-left" /><span>Voltar</span></button>}
        {hasDishes && <p className="order-total"><Icon name="receipt" /><span>Pratos <strong>{formatBrl(totalCents)}</strong><small>pago no local</small></span></p>}
        <div className="order-footer-actions">
          {step === 'dishes' && !hasDishes && <button type="button" className="btn btn-ghost" onClick={onNext}><span>Pular</span></button>}
          <button key={step} type={isReview ? 'submit' : 'button'} className="btn btn-primary" aria-busy={isSubmitting} disabled={isSubmitting} onClick={isReview ? undefined : onNext}>
            <Icon name={isReview ? 'check' : 'arrow-right'} />
            <span>{isSubmitting ? 'Enviando…' : NEXT_LABEL[step]}</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
