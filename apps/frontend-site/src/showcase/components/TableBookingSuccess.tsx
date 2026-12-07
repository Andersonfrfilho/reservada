// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import type { SiteBookingResult } from '../../api/types';
import { t } from '../../i18n/messages';
import { formatFullDate } from '../stayDates';
import { Icon } from './Icon';

type TableBookingSuccessProps = { readonly result: SiteBookingResult; readonly date: Date | undefined; readonly time: string; readonly partyLabel: string; readonly onClose: () => void };

type DescribeOutcomeParams = Pick<TableBookingSuccessProps, 'result' | 'date' | 'time' | 'partyLabel'>;

function describeOutcome({ result, date, time, partyLabel }: DescribeOutcomeParams): string {
  return [
    date === undefined ? '' : t('table.success.when', { date: formatFullDate(date), time, party: partyLabel }),
    t('table.success.teamConfirms'),
    result.orderCode === null ? '' : t('table.success.dishesPaid', { code: result.orderCode }),
  ].filter((part) => part !== '').join(' ');
}

export function TableBookingSuccess({ result, date, time, partyLabel, onClose }: TableBookingSuccessProps): ReactNode {
  return (
    <div className="success-panel" role="status">
      <svg className="success-check" viewBox="0 0 52 52" aria-hidden="true">
        <circle className="success-circle" cx="26" cy="26" r="24" fill="none" />
        <path className="success-tick" d="M14 27l8 8 16-17" fill="none" />
      </svg>
      <h3 tabIndex={-1}>{t('table.success.title')}</h3>
      <p className="success-code"><Icon name="receipt" /><span>{t('table.success.code')} <strong>{result.code}</strong></span></p>
      <p className="portal-note">
        <Icon name="utensils" />
        <span>{describeOutcome({ result, date, time, partyLabel })}</span>
      </p>
      <div className="checkout-actions">
        <Link className="btn btn-primary" to={`/conta?reserva=${encodeURIComponent(result.code)}`} onClick={onClose}><Icon name="user" /><span>{t('table.success.track')}</span></Link>
        <button type="button" className="btn btn-ghost" onClick={onClose}><Icon name="check" /><span>{t('table.success.done')}</span></button>
      </div>
    </div>
  );
}
