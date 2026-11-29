// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../i18n/messages';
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

const NEXT_LABEL_KEYS = { table: 'table.footer.continue', dishes: 'table.footer.reviewOrder', review: 'table.footer.confirm' } as const;

export function TableBookingFooter({ step, totalCents, hasDishes, isSubmitting, onBack, onNext }: TableBookingFooterProps): ReactNode {
  const isReview = step === 'review';
  return (
    <footer className={`order-footer is-${step}`}>
      <div className="order-footer-row">
        {step !== 'table' && <button type="button" className="btn btn-ghost" onClick={onBack}><Icon name="arrow-left" /><span>{t('table.footer.back')}</span></button>}
        {hasDishes && <p className="order-total"><Icon name="receipt" /><span>{t('table.footer.dishes')} <strong>{formatBrl(totalCents)}</strong><small>{t('table.footer.paidOnSite')}</small></span></p>}
        <div className="order-footer-actions">
          {step === 'dishes' && !hasDishes && <button type="button" className="btn btn-ghost" onClick={onNext}><span>{t('table.footer.skip')}</span></button>}
          <button key={step} type={isReview ? 'submit' : 'button'} className="btn btn-primary" aria-busy={isSubmitting} disabled={isSubmitting} onClick={isReview ? undefined : onNext}>
            <Icon name={isReview ? 'check' : 'arrow-right'} />
            <span>{isSubmitting ? t('table.footer.sending') : t(NEXT_LABEL_KEYS[step])}</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
