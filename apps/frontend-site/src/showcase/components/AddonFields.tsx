// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, type ReactNode } from 'react';

import { useIsPrepaidBooking, useIsWelcomeSurpriseEnabled } from '../../context/SiteContext';
import { t } from '../../i18n/messages';
import { addonNoticeMessage, describeSiteAddonPrice, groupAddons, isAddonApplicable, isAddonNoticeTooShort } from '../../lib/addons';
import type { WelcomeDraft } from '../../lib/welcome';
import { toIso } from '../stayDates';
import { useAddons } from '../ShowcaseContext';
import { CribSwitch } from './CribSwitch';
import { Icon } from './Icon';

type AddonFieldsProps = {
  readonly idPrefix: string;
  readonly welcome: WelcomeDraft;
  readonly onChange: (welcome: WelcomeDraft) => void;
  // Where the booking is (lodging | event), its package and arrival day; tables never offer add-ons.
  readonly category: string;
  readonly packageId: string;
  // False when this booking is known not to be paid up front (the quote says so, or the site is not prepaid); true while undecided.
  readonly isPrepaidQuote: boolean;
  readonly checkIn: string;
};

// The company's optional extras for this booking: the ones offered whatever the occasion, plus those tied to the occasion chosen below.
export function AddonFields({ idPrefix, welcome, onChange, category, packageId, checkIn, isPrepaidQuote }: AddonFieldsProps): ReactNode {
  const all = useAddons();
  const isWelcomeSurpriseEnabled = useIsWelcomeSurpriseEnabled();
  const isPrepaid = useIsPrepaidBooking() && category === 'lodging' && isPrepaidQuote;
  const target = { category, packageId: packageId === '' ? null : packageId, occasionKind: welcome.occasionKind === '' ? null : welcome.occasionKind };
  const offered = all.filter((addon) => isAddonApplicable(addon, target));
  const isOccasionHintShown = isWelcomeSurpriseEnabled && welcome.occasionKind === '' && all.some((addon) => addon.rules.occasionKinds.length > 0 && isAddonApplicable({ ...addon, rules: { ...addon.rules, occasionKinds: [] } }, target));
  const offeredIds = offered.map((addon) => addon.id).join();

  useEffect(() => {
    const kept = welcome.addonIds.filter((id) => offeredIds.split(',').includes(id));
    if (kept.length !== welcome.addonIds.length) onChange({ ...welcome, addonIds: kept });
  }, [offeredIds]);

  if (offered.length === 0 && !isOccasionHintShown) return null;
  const today = toIso(new Date());
  function toggle(id: string, isOn: boolean): void {
    onChange({ ...welcome, addonIds: isOn ? [...welcome.addonIds, id] : welcome.addonIds.filter((chosen) => chosen !== id) });
  }
  return (
    <section className="addon-fields" aria-labelledby={`${idPrefix}AddonsTitle`} data-preview-field="addons">
      <h4 id={`${idPrefix}AddonsTitle`} className="addon-fields-title"><Icon name="sparkles" />{t('booking.addons.title')} <em>{t('booking.common.optional')}</em></h4>
      {groupAddons(offered).map((group) => (
        <div className="addon-group" key={group.groupName}>
          <p className="addon-group-name">{group.groupName}</p>
          {group.addons.map((addon) => (
            <div className="addon-offer" key={addon.id}>
              <CribSwitch id={`${idPrefix}Addon${addon.id}`} label={`${addon.name} · ${describeSiteAddonPrice(addon)}`} isOn={welcome.addonIds.includes(addon.id)} onChange={(isOn) => toggle(addon.id, isOn)} />
              {addon.description !== '' && <p className="booking-hint">{addon.description}</p>}
              {welcome.addonIds.includes(addon.id) && isAddonNoticeTooShort({ rules: addon.rules, checkIn, today }) && addon.rules.minimumNoticeDays !== null
                && <p className="booking-hint" role="status"><Icon name="clock" />{addonNoticeMessage(addon.rules.minimumNoticeDays, t)}</p>}
            </div>
          ))}
        </div>
      ))}
      {isOccasionHintShown && <p className="booking-hint"><Icon name="party" />{t('booking.addons.occasionHint')}</p>}
      <p className="booking-hint">{t(isPrepaid ? 'booking.addons.priceNotePrepaid' : 'booking.addons.priceNote')}</p>
    </section>
  );
}
