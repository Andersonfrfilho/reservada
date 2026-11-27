// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, type ReactNode } from 'react';

import { addonNoticeMessage, describeAddonPrice, groupAddons, isAddonApplicable, isAddonNoticeTooShort } from '../../lib/addons';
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
  readonly checkIn: string;
};

// The company's optional extras for this booking: the ones offered whatever the occasion, plus those tied to the occasion chosen below.
export function AddonFields({ idPrefix, welcome, onChange, category, packageId, checkIn }: AddonFieldsProps): ReactNode {
  const all = useAddons();
  const target = { category, packageId: packageId === '' ? null : packageId, occasionKind: welcome.occasionKind === '' ? null : welcome.occasionKind };
  const offered = all.filter((addon) => isAddonApplicable(addon, target));
  const isOccasionHintShown = welcome.occasionKind === '' && all.some((addon) => addon.rules.occasionKinds.length > 0 && isAddonApplicable({ ...addon, rules: { ...addon.rules, occasionKinds: [] } }, target));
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
      <h4 id={`${idPrefix}AddonsTitle`} className="addon-fields-title"><Icon name="sparkles" />Opcionais <em>opcional</em></h4>
      {groupAddons(offered).map((group) => (
        <div className="addon-group" key={group.groupName}>
          <p className="addon-group-name">{group.groupName}</p>
          {group.addons.map((addon) => (
            <div className="addon-offer" key={addon.id}>
              <CribSwitch id={`${idPrefix}Addon${addon.id}`} label={`${addon.name} · ${describeAddonPrice(addon)}`} isOn={welcome.addonIds.includes(addon.id)} onChange={(isOn) => toggle(addon.id, isOn)} />
              {addon.description !== '' && <p className="booking-hint">{addon.description}</p>}
              {welcome.addonIds.includes(addon.id) && isAddonNoticeTooShort({ rules: addon.rules, checkIn, today }) && addon.rules.minimumNoticeDays !== null
                && <p className="booking-hint" role="status"><Icon name="clock" />{addonNoticeMessage(addon.rules.minimumNoticeDays)}</p>}
            </div>
          ))}
        </div>
      ))}
      {isOccasionHintShown && <p className="booking-hint"><Icon name="party" />Comemorando algo? Escolha a ocasião em “Surpresa de boas-vindas” para ver os opcionais da data.</p>}
      <p className="booking-hint">O valor é confirmado pela equipe depois do pedido; nada é cobrado agora.</p>
    </section>
  );
}
