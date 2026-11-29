// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { canAskAboutPet, PROFILE_NO_MATCH_MESSAGE, quoteProfile } from '../../../../api/src/shared/booking/packageBookingRules';
import type { PackagePricing } from '@/api/packageRulesApi';
import { formatCents } from '@/lib/format';
import { Toggle } from '@/ui/Field';

import { PriceBreakdown } from '../catalog/packageRules/PriceBreakdown';

type ProfileChoiceProps = {
  readonly pricing: PackagePricing;
  readonly adults: number;
  readonly children: number;
  readonly hasPet: boolean;
  readonly onPetChange: (hasPet: boolean) => void;
};

// For a package whose profiles follow the party: the profile and the estimate update with the steppers, and a party no profile takes says so.
export function ProfileChoice({ pricing, adults, children, hasPet, onPetChange }: ProfileChoiceProps): ReactNode {
  const party = { adults, children };
  const quote = quoteProfile({ pricing, party: { ...party, hasPet } });
  const profile = quote?.profile;
  return (
    <div className="profile-choice">
      {canAskAboutPet({ pricing, party }) ? <Toggle label="Vai levar pet?" isChecked={hasPet} onChange={onPetChange} /> : null}
      {profile
        ? <><p className="party-total" role="status"><strong>{profile.label}</strong>{' '}· {formatCents(profile.priceCents)}</p>{quote && quote.lines.length > 0 ? <PriceBreakdown lines={quote.lines} totalCents={profile.priceCents} /> : null}</>
        : <p className="form-error" role="alert">{PROFILE_NO_MATCH_MESSAGE}</p>}
    </div>
  );
}
