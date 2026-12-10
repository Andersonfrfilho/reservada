// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi, type PayMethod } from '../../api/publicApi';
import type { GuestPayment } from '../../api/types';
import { t } from '../../i18n/messages';
import { Icon } from './Icon';
import { METHOD_ICON } from './PackageBookingSummary';

type PaymentMethodSwitchProps = {
  readonly code: string;
  // The way to pay now: changes after a swap, and the options are read again.
  readonly method: PayMethod | undefined;
  // The way already chosen is offered again only when it has no charge to pay (it failed or was never made); with its form, QR code or boleto on screen it is not.
  readonly canRegenerate?: boolean;
  // Nothing was made yet (a boleto still waiting for the CPF): the hint does not talk about a previous payment.
  readonly hasNoCharge?: boolean;
  // Tells the parent while the new charge is being made, so it can hold the payment area with a skeleton instead of jumping.
  readonly onBusyChange?: (isBusy: boolean) => void;
  readonly onChanged: (params: { readonly method: PayMethod; readonly payment: GuestPayment }) => void;
};

// While nothing was paid, a signed-in guest can pick another way (the server takes the old charge off the provider and makes the new one). Nothing shows when
// no other way fits these dates, the changes ran out or the reservation is not waiting for payment any more.
export function PaymentMethodSwitch({ code, method, canRegenerate = false, hasNoCharge = false, onBusyChange, onChanged }: PaymentMethodSwitchProps): ReactNode {
  const [allowed, setAllowed] = useState<readonly PayMethod[]>([]);
  const [busy, setBusy] = useState<PayMethod | undefined>(undefined);
  const [failure, setFailure] = useState<string | undefined>(undefined);

  useEffect(() => {
    let isActive = true;
    publicApi.fetchPaymentMethodOptions(code).then((options) => { if (isActive) setAllowed(options.allowed); }).catch(() => { if (isActive) setAllowed([]); });
    return () => { isActive = false; };
  }, [code, method]);

  async function change(next: PayMethod): Promise<void> {
    setBusy(next);
    setFailure(undefined);
    onBusyChange?.(true);
    try {
      await publicApi.changePaymentMethod(code, next);
      onChanged({ method: next, payment: await publicApi.fetchReservationPayment(code) });
    } catch (error: unknown) {
      setFailure(describeError(error));
    } finally {
      setBusy(undefined);
      onBusyChange?.(false);
    }
  }

  const offered = allowed.filter((option) => option !== method || canRegenerate);
  if (offered.length === 0) return null;
  return (
    <div className="payment-switch is-compact" aria-busy={busy !== undefined}>
      <p className="portal-note"><Icon name="receipt" /><span><strong>{t(canRegenerate ? 'payment.switch.chooseTitle' : 'payment.switch.title')}</strong> {t(canRegenerate ? 'payment.switch.chooseHint' : hasNoCharge ? 'payment.switch.hintNoCharge' : 'payment.switch.hint')}</span></p>
      <div className="payment-switch-actions">
        {offered.map((option) => (
          <button key={option} type="button" className="btn btn-ghost btn-compact" aria-busy={busy === option} disabled={busy !== undefined} onClick={() => void change(option)}>
            <Icon name={METHOD_ICON[option]} /><span>{busy === option ? t(canRegenerate ? 'payment.switch.creating' : 'payment.switch.busy') : t(canRegenerate ? 'payment.switch.choose' : 'payment.switch.action', { method: t(`payment.switch.${option}`) })}</span>
          </button>
        ))}
      </div>
      {failure === undefined ? null : <p className="card-pay-error" role="alert">{failure}</p>}
    </div>
  );
}
