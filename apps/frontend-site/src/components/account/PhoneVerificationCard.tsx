// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';

import { publicApi } from '../../api/publicApi';
import type { GuestMe, PhoneVerificationStart } from '../../api/types';
import { useGuest } from '../../context/GuestContext';
import { t } from '../../i18n/messages';
import { formatPhoneDisplay } from '../../lib/phoneMask';
import { buildWhatsappLink } from '../../lib/accountSelfService';
import { Icon } from '../../showcase/components/Icon';
import { PortalField } from '../../showcase/components/PortalField';
import { FormFeedback } from './AccountSection';
import { useAccountSubmit } from './useAccountSubmit';

const POLL_MILLISECONDS = 4000;
const INBOUND_METHOD = 'whatsapp-inbound';

// Free confirmation: the guest sends a ready message from their own number; this page asks the account every few seconds until it flips.
export function PhoneVerificationCard({ guest, initial }: { readonly guest: GuestMe; readonly initial: PhoneVerificationStart | undefined }): ReactNode {
  const { refresh } = useGuest();
  const [start, setStart] = useState<PhoneVerificationStart | undefined>(initial);
  const [code, setCode] = useState('');
  const starting = useAccountSubmit();
  const typing = useAccountSubmit();
  const isWaiting = start !== undefined && !guest.phoneVerified;

  useEffect(() => { if (initial !== undefined) setStart(initial); }, [initial]);

  useEffect(() => {
    if (!isWaiting) return undefined;
    const timer = setInterval(() => { if (!document.hidden) void refresh().catch(() => undefined); }, POLL_MILLISECONDS);
    return () => clearInterval(timer);
  }, [isWaiting, refresh]);

  if (guest.phoneVerified) return start === undefined ? null : <p className="empty-note is-success" role="status"><Icon name="check-circle" />{t('account.phoneVerification.verified')}</p>;

  const inbound = start?.method === INBOUND_METHOD ? start.inbound : undefined;
  const link = inbound?.whatsappNumber ? buildWhatsappLink({ number: inbound.whatsappNumber, message: inbound.message }) : undefined;

  async function handleGenerate(): Promise<void> {
    await starting.submit(async () => { setStart(await publicApi.startGuestPhoneVerification()); });
  }

  async function handleTypedCode(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    await typing.submit(async () => { await publicApi.verifyGuestPhone(code); await refresh(); });
  }

  return (
    <div className="phone-verification" role="region" aria-label={t('account.phoneVerification.region')}>
      <p><Icon name="phone" />{t('account.phoneVerification.confirmThat', { phone: formatPhoneDisplay(guest.phone) })}</p>
      {start === undefined && (
        <button type="button" className="btn btn-primary" disabled={starting.isSending} onClick={() => void handleGenerate()}>
          <Icon name="whatsapp" />{starting.isSending ? t('account.phoneVerification.preparing') : t('account.phoneVerification.viaWhatsapp')}
        </button>
      )}
      {link !== undefined && (
        <>
          <a className="btn btn-primary" href={link} target="_blank" rel="noreferrer"><Icon name="whatsapp" />{t('account.phoneVerification.viaWhatsapp')}</a>
          <p className="field-hint" role="status">{t('account.phoneVerification.sendMessage')}</p>
        </>
      )}
      {start !== undefined && link === undefined && (
        <form className="account-form" onSubmit={(event) => void handleTypedCode(event)} noValidate>
          <PortalField id="phone-code" label={t('account.phoneVerification.codeLabel')} icon="key" error={typing.error?.field === 'general' ? undefined : typing.error?.message}>
            <input id="phone-code" type="text" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} />
          </PortalField>
          <FormFeedback error={typing.error} isDone={false} successText="" />
          <button type="submit" className="btn btn-primary" disabled={typing.isSending || code.trim().length < 4}><Icon name="check" />{t('account.phoneVerification.confirmCode')}</button>
        </form>
      )}
      <FormFeedback error={starting.error} isDone={false} successText="" />
    </div>
  );
}
