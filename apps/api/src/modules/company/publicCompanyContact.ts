// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CompanyProfile } from './company.types';

// The only company-profile fields that may reach a public page (schema.org markup): never the legal name, tax id or e-mail.
export type PublicCompanyContact = {
  readonly phone: string;
  readonly address: {
    readonly street: string;
    readonly streetNumber: string;
    readonly district: string;
    readonly city: string;
    readonly state: string;
    readonly postalCode: string;
  };
};

export function toPublicCompanyContact(profile: CompanyProfile): PublicCompanyContact {
  const { address } = profile;
  return {
    phone: profile.phone,
    address: { street: address.street, streetNumber: address.streetNumber, district: address.district, city: address.city, state: address.state, postalCode: address.postalCode },
  };
}
