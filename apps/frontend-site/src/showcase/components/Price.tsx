// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { approximatePrice } from '../../lib/exchangeRates';
import { t } from '../../i18n/messages';
import { formatBrl } from '../buildOffers';

type PriceProps = { readonly cents: number };

// Every BRL price on the site: the amount in reais and, in the other languages, a discreet "≈ US$ 395" with the house tooltip.
export function Price({ cents }: PriceProps) {
  const approximation = approximatePrice(cents);
  if (approximation === undefined) return <>{formatBrl(cents)}</>;
  const { tooltip } = approximation;
  const source = tooltip.sourceKey === undefined ? tooltip.sourceName : t(tooltip.sourceKey);
  return (
    <>
      {formatBrl(cents)}
      {' '}
      <span className="price-approx" aria-hidden="true" data-tip={t('common.price.approxTip', { source, date: tooltip.date, oneUnit: tooltip.oneUnit, rate: tooltip.rate })}>{approximation.text}</span>
    </>
  );
}
