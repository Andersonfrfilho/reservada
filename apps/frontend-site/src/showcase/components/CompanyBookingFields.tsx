// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { tNodes } from '../../i18n/tNodes';
import { t } from '../../i18n/messages';
import { maskBrazilianDocumentInput, normalizePersonName } from '../../lib/brazilianDocuments';
import type { ReservationFormState } from '../../hooks/useReservationForm';
import { Icon } from './Icon';
import { PortalField } from './PortalField';

type CompanyBookingFieldsProps = { readonly form: ReservationFormState };

function LookupNote({ form }: CompanyBookingFieldsProps): ReactNode {
  const { lookup } = form;
  // Same footprint as the answer card, so the form does not jump when the lookup arrives.
  if (lookup.status === 'loading') return <div className="company-found is-loading" role="status" aria-busy="true"><span className="sr-only">{t('booking.company.checking')}</span><i className="skeleton skeleton-company" aria-hidden="true" /></div>;
  if (lookup.status !== 'done') return null;
  if (lookup.lookup.status === 'found' && !lookup.lookup.isActive) {
    return <p className="portal-note is-refused" role="alert"><Icon name="x-circle" /><span>{tNodes('booking.company.inactive', { status: <strong>{lookup.lookup.registrationStatus}</strong> })}</span></p>;
  }
  if (lookup.lookup.status === 'found') {
    return (
      <div className="company-found reveal-in" role="status">
        <Icon name="check-circle" />
        <div><strong>{lookup.lookup.tradeName}</strong><small>{t('booking.company.foundDetail', { legalName: lookup.lookup.legalName, status: lookup.lookup.registrationStatus })}</small></div>
      </div>
    );
  }
  return <p className="portal-note" role="status"><Icon name="clock" /><span>{t('booking.company.unavailable')}</span></p>;
}

// "Em meu nome" or "Em nome de uma empresa": a company CNPJ is looked up on the server (the answer fills the name, an inactive one is refused).
export function CompanyBookingFields({ form }: CompanyBookingFieldsProps): ReactNode {
  const { values, errors, lookup } = form;
  const isUnavailable = lookup.status === 'done' && lookup.lookup.status === 'unavailable';
  return (
    <div className="company-booking">
      <span className="field-label" id="billingLabel"><Icon name="briefcase" />{t('booking.company.billingLabel')}</span>
      <div className="day-chips" role="group" aria-labelledby="billingLabel">
        <button type="button" className="filter-pill" aria-pressed={!values.isCompany} onClick={() => form.setField('isCompany', false)}>{t('booking.company.myName')}</button>
        <button type="button" className="filter-pill" aria-pressed={values.isCompany} onClick={() => form.setField('isCompany', true)}>{t('booking.company.aCompany')}</button>
      </div>
      {values.isCompany ? (
        <>
          <PortalField id="cnpj" label={t('booking.company.cnpj')} icon="briefcase" error={errors.cnpj}>
            <input id="cnpj" inputMode="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={18} placeholder="00.000.000/0000-00" value={values.cnpj}
              aria-invalid={errors.cnpj !== undefined} aria-describedby="cnpjError" onChange={(event) => form.setField('cnpj', maskBrazilianDocumentInput(event.target.value))} />
          </PortalField>
          <LookupNote form={form} />
          {isUnavailable ? (
            <PortalField id="legalName" label={t('booking.company.legalName')} icon="briefcase" error={errors.legalName}>
              <input id="legalName" autoComplete="organization" maxLength={200} value={values.legalName} aria-invalid={errors.legalName !== undefined} aria-describedby="legalNameError"
                onBlur={() => form.setField('legalName', normalizePersonName(values.legalName) === '' ? '' : values.legalName.trim())} onChange={(event) => form.setField('legalName', event.target.value)} />
            </PortalField>
          ) : null}
          <p className="booking-hint">{t('booking.company.hint')}</p>
        </>
      ) : null}
    </div>
  );
}
