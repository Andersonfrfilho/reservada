// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, type ReactNode } from 'react';

import type { AddonView } from '@/api/addonsApi';
import { describeAddonPrice, groupAddons, isAddonApplicable } from '@/lib/addons';
import type { WelcomeDraft } from '@/lib/welcome';
import { Toggle } from '@/ui/Field';

type AddonsSectionProps = {
  addons: readonly AddonView[];
  welcome: WelcomeDraft;
  kind: string;
  packageId: string | null;
  onChange: (welcome: WelcomeDraft) => void;
};

// Optional extras of the reservation: those offered whatever the occasion plus those tied to the occasion chosen above; one that no longer applies is dropped.
export function AddonsSection({ addons, welcome, kind, packageId, onChange }: AddonsSectionProps): ReactNode {
  const target = { category: kind, packageId, occasionKind: welcome.occasionKind === '' ? null : welcome.occasionKind };
  const offered = addons.filter((addon) => isAddonApplicable(addon, target));
  const offeredKey = offered.map((addon) => addon.id).join();
  useEffect(() => {
    const kept = welcome.addonIds.filter((id) => offeredKey.split(',').includes(id));
    if (kept.length !== welcome.addonIds.length) onChange({ ...welcome, addonIds: kept });
  }, [offeredKey]);
  if (offered.length === 0) return null;
  function toggle(id: string, isOn: boolean): void {
    onChange({ ...welcome, addonIds: isOn ? [...welcome.addonIds, id] : welcome.addonIds.filter((chosen) => chosen !== id) });
  }
  return (
    <section className="card-inline" aria-label="Opcionais">
      <h4>Opcionais</h4>
      <p className="muted">Pedidos junto da reserva; o valor é combinado com o hóspede.</p>
      {groupAddons(offered).map((group) => (
        <div key={group.groupName}>
          <p className="muted"><strong>{group.groupName}</strong></p>
          {group.addons.map((addon) => (
            <Toggle key={addon.id} label={`${addon.name} (${describeAddonPrice(addon)})`} isChecked={welcome.addonIds.includes(addon.id)} onChange={(isOn) => toggle(addon.id, isOn)} />
          ))}
        </div>
      ))}
    </section>
  );
}
