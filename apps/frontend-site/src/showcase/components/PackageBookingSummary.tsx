// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { describeSchedule, estimatePrice, withAdjustmentLine, type PartyComposition } from '../../../../api/src/shared/booking/packageBookingRules';
import { t } from '../../i18n/messages';
import type { StayQuoteView } from '../../api/types';
import { useIsPaymentDetailInSummary, useIsPrepaidBooking } from '../../context/SiteContext';
import { useCompanyTimeZone } from '../../context/useCompanyTimeZone';
import { formatCurrencyCents } from '../../i18n/formatters';
import { formatDate } from '../../lib/format';
import { formatHoldDeadline } from '../../lib/holdDeadline';
import { effectivePaymentMethod, offeredPaymentMethods, type PayMethod } from '../../lib/paymentMethods';
import { useStayCalendar } from '../hooks/useStayCalendar';
import { resolveOfferStay } from '../stayCalendar';
import { parseIso } from '../stayDates';
import type { Offer } from '../offer.types';
import { PixCouponRules } from './PixCouponRules';
import { Icon } from './Icon';
import { Price } from './Price';

type PackageBookingSummaryProps = { readonly offer: Offer | undefined; readonly checkIn: string; readonly checkOut: string; readonly priceOptionKey: string; readonly party?: PartyComposition | undefined; readonly quote: StayQuoteView | undefined;
  // The guest pays the whole total now instead of the deposit; the choice is offered only when a balance would remain.
  readonly isPayingInFull?: boolean | undefined; readonly onPayInFullChange?: ((isFull: boolean) => void) | undefined;
  // The way to pay the hold; a boleto needs the CPF typed on the form, so a signed-in guest (no CPF on the form) is not offered it.
  readonly paymentMethod?: PayMethod | undefined; readonly onPaymentMethodChange?: ((method: PayMethod) => void) | undefined; readonly isBoletoAllowed?: boolean | undefined;
  // Takes the coupon off (the total is quoted again without it); offered on the discount line while a coupon is applied.
  readonly onRemoveCoupon?: (() => void) | undefined };

export const METHOD_ICON: Readonly<Record<PayMethod, 'qr' | 'credit-card' | 'receipt'>> = { pix: 'qr', card: 'credit-card', boleto: 'receipt' };

// The server's words for what lowered the price (the offer, the coupon, or both); empty when nothing did.
function describeDiscountLabel(quote: Extract<StayQuoteView, { readonly status: 'priced' }>): string {
  const byCoupon = quote.coupon?.status === 'applied' && quote.coupon.discountCents > 0 ? t('reservation.packageSummary.byCoupon', { code: quote.coupon.code }) : '';
  const byOffer = quote.offer === null ? '' : t('reservation.packageSummary.byOffer', { name: quote.offer.name });
  return [byOffer, byCoupon].filter((label) => label !== '').join(' + ');
}

// Times of the package and the estimate for the chosen dates/profile (spec 006); the team confirms the final value.
export function PackageBookingSummary({ offer, checkIn, checkOut, priceOptionKey, party, quote, isPayingInFull = false, onPayInFullChange, paymentMethod, onPaymentMethodChange, isBoletoAllowed = true, onRemoveCoupon }: PackageBookingSummaryProps): ReactNode {
  const calendar = useStayCalendar();
  const isPrepaidSite = useIsPrepaidBooking();
  const isPaymentDetailShown = useIsPaymentDetailInSummary();
  const timeZone = useCompanyTimeZone();
  const details = offer?.details;
  if (offer === undefined || details === undefined || offer.packageCategory === undefined) return null;
  const schedule = describeSchedule({ rules: details.booking, kind: offer.packageCategory, translate: t });
  const arrival = parseIso(checkIn);
  // The season's own pricing (when it has one) and the package length the profile price is for.
  const pricing = (arrival === undefined ? undefined : resolveOfferStay({ offer, calendar, date: arrival })?.pricing) ?? details.pricing;
  // The total is the server's; the itemized lines (in the visitor's language) are kept, with an adjustment line when holiday nights or pro rata move the total.
  const itemized = checkIn === '' || quote?.status !== 'priced' ? undefined : estimatePrice({
    pricing, kind: offer.packageCategory, checkIn, checkOut: checkOut === '' ? null : checkOut, optionKey: priceOptionKey === '' ? null : priceOptionKey, party, translate: t, baseNights: details.booking.nights,
  });
  const methods = offeredPaymentMethods({ quote, isBoletoAllowed });
  const chosenMethod = effectivePaymentMethod({ chosen: paymentMethod, offered: methods });
  const pixPercent = quote?.status === 'priced' && methods.includes('pix') ? quote.pixDiscountPercent ?? 0 : 0;
  const pixCents = quote?.status === 'priced' ? quote.pixDiscountCents ?? 0 : 0;
  const estimate = quote?.status !== 'priced' ? undefined : {
    totalCents: quote.listPriceCents, finalCents: quote.totalCents, optionLabel: quote.optionLabel, discountLabel: describeDiscountLabel(quote), depositCents: quote.depositCents, balanceDueOn: quote.balanceDueOn ?? null,
    deadline: formatHoldDeadline({ expiresAt: chosenMethod === 'boleto' ? quote.boletoHoldExpiresAt ?? quote.holdExpiresAt : quote.holdExpiresAt, timeZone }),
    isPrepaid: isPrepaidSite && quote.willHold,
    lines: itemized?.lines !== undefined && itemized.lines.length > 0 ? withAdjustmentLine({ lines: itemized.lines, totalCents: quote.listPriceCents, translate: t }) : undefined,
  };
  const isPaymentMissing = isPrepaidSite && quote?.status === 'on_request';
  if (schedule === '' && estimate === undefined) return null;
  const discountCents = estimate === undefined ? 0 : Math.max(0, estimate.totalCents - estimate.finalCents);
  const canRemoveCoupon = onRemoveCoupon !== undefined && quote?.status === 'priced' && quote.coupon?.status === 'applied';
  const guests = party === undefined ? '' : [t('reservation.packageSummary.table.adults', { n: party.adults }), party.children > 0 ? t('reservation.packageSummary.table.children', { n: party.children }) : ''].filter((part) => part !== '').join(' · ');
  const canChoose = estimate !== undefined && estimate.isPrepaid && estimate.finalCents > estimate.depositCents;
  // The company charges the whole total when booking (no deposit): the same lines as paying in full, with no choice to make.
  const isFull = (isPayingInFull && canChoose) || (estimate !== undefined && estimate.isPrepaid && estimate.finalCents <= estimate.depositCents);
  // The Pix discount is on the charge (the deposit, or the whole total when paid in full): shown as lines, following the way chosen.
  const payableBase = estimate === undefined ? 0 : isFull ? estimate.finalCents : estimate.depositCents;
  const showPixLines = estimate?.isPrepaid === true && pixPercent > 0 && pixCents > 0 && payableBase > 0;
  const notes = estimate === undefined ? [] : [
    isFull && canChoose ? t('reservation.packageSummary.table.noteFull') : estimate.isPrepaid ? t('reservation.packageSummary.table.noteHeld') : t('reservation.packageSummary.table.noteEstimate'),
    ...(discountCents > 0 && estimate.isPrepaid ? [t('reservation.packageSummary.table.noteCoupon')] : []),
  ];
  return (
    <div className="portal-note package-summary" role="status">
      <div className="summary-table-wrap">
        {isPaymentMissing ? <p className="summary-table-note is-reason" role="note">{t('reservation.packageSummary.noPaymentReason')}</p> : null}
        <table className="summary-table">
          <tbody>
            {schedule === '' ? null : <tr><th scope="row">{t('reservation.packageSummary.table.period')}</th><td>{schedule}</td></tr>}
            {guests === '' ? null : <tr><th scope="row">{t('reservation.packageSummary.table.guests')}</th><td>{guests}</td></tr>}
            {estimate?.lines?.map((line, index) => <tr key={index}><th scope="row">{line.label}</th><td><Price cents={line.cents} /></td></tr>)}
            {estimate === undefined ? null : <>
              {discountCents > 0 ? <tr className="is-discount"><th scope="row">{t('reservation.packageSummary.table.discount', { label: estimate.discountLabel })}{canRemoveCoupon ? <> <button type="button" className="summary-remove-coupon" onClick={onRemoveCoupon}>{t('campaign.coupon.remove')}</button></> : null}</th><td>−<Price cents={discountCents} /></td></tr> : null}
              <tr className="is-total"><th scope="row">{t('reservation.packageSummary.table.total')}</th><td><Price cents={estimate.finalCents} /></td></tr>
              {showPixLines ? (chosenMethod === 'pix'
                ? <>
                  <tr className="is-discount"><th scope="row">{t('reservation.packageSummary.table.pixDiscountLine', { percent: pixPercent })}</th><td>−<Price cents={pixCents} /></td></tr>
                  <tr className="is-total"><th scope="row">{t('reservation.packageSummary.table.payablePix')}</th><td><Price cents={payableBase - pixCents} /></td></tr>
                </>
                : <tr className="is-total"><th scope="row">{t('reservation.packageSummary.table.payableCard')}</th><td><Price cents={payableBase} /></td></tr>) : null}
              {/* One payment of the whole total (no deposit to choose): the total says it all unless the company asked for the lines; the deadline comes with the payment screen and the e-mail. */}
              {estimate.isPrepaid && (canChoose || !isFull || isPaymentDetailShown) ? <>
                <tr className="is-deposit"><th scope="row">{isFull ? t('reservation.packageSummary.table.paidNow') : t('reservation.packageSummary.table.deposit')}</th><td><Price cents={isFull ? estimate.finalCents : estimate.depositCents} /></td></tr>
                {isFull || estimate.finalCents <= estimate.depositCents ? null : <tr><th scope="row">{estimate.balanceDueOn === null ? t('reservation.packageSummary.table.balance') : t('reservation.packageSummary.table.balanceDue', { date: formatDate(estimate.balanceDueOn) })}</th><td><Price cents={Math.max(0, estimate.finalCents - estimate.depositCents)} /></td></tr>}
                {estimate.deadline === undefined ? null : <tr><th scope="row">{t('reservation.packageSummary.table.payBy')}</th><td>{estimate.deadline}</td></tr>}
              </> : null}
            </>}
          </tbody>
        </table>
        {canChoose && onPayInFullChange !== undefined && estimate !== undefined ? (
          <fieldset className="pay-choice">
            <legend>{t('reservation.packageSummary.table.payChoiceLegend')}</legend>
            <label className={isFull ? '' : 'is-selected'}><input type="radio" name="payInFull" checked={!isFull} onChange={() => onPayInFullChange(false)} /><span>{t('reservation.packageSummary.table.payDeposit', { amount: formatCurrencyCents(estimate.depositCents) })}</span></label>
            <label className={isFull ? 'is-selected' : ''}><input type="radio" name="payInFull" checked={isFull} onChange={() => onPayInFullChange(true)} /><span>{t('reservation.packageSummary.table.payFull', { amount: formatCurrencyCents(estimate.finalCents) })}</span></label>
          </fieldset>
        ) : null}
        {estimate?.isPrepaid && methods.length > 1 && onPaymentMethodChange !== undefined ? (
          <fieldset className="pay-choice pay-method-choice" data-count={methods.length}>
            <legend>{t('reservation.packageSummary.table.methodLegend')}</legend>
            {methods.map((method) => (
              <label key={method} className={method === chosenMethod ? 'is-selected' : ''}>
                <input type="radio" name="paymentMethod" checked={method === chosenMethod} onChange={() => onPaymentMethodChange(method)} />
                <Icon name={METHOD_ICON[method]} />
                <span>{t(`reservation.packageSummary.table.method.${method}`)}{method === 'pix' && pixPercent > 0 ? <small className="pix-discount-badge"> · {t('reservation.packageSummary.table.pixDiscountBadge', { percent: pixPercent })}</small> : null}</span>
              </label>
            ))}
          </fieldset>
        ) : null}
        {estimate?.isPrepaid && chosenMethod === 'pix' && pixPercent > 0 && estimate.depositCents > 0 ? (
          <p className="summary-table-note pix-discount-note">{t('reservation.packageSummary.table.pixDiscountNote', { percent: pixPercent, amount: formatCurrencyCents(estimate.depositCents - pixCents), saving: formatCurrencyCents(pixCents) })}</p>
        ) : null}
        {estimate?.isPrepaid && pixPercent > 0 && estimate.depositCents > 0 ? <PixCouponRules percent={pixPercent} /> : null}
        {notes.map((note) => <p className="summary-table-note" key={note}>{note}</p>)}
      </div>
    </div>
  );
}
