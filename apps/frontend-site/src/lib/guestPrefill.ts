// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { GuestMe } from '../api/types';
import { maskPhone, stripCountryCode } from './phoneMask';

type GuestContactFields = { readonly guestName: string; readonly guestEmail: string; readonly guestPhone: string };

function ownContactOf(guest: GuestMe): GuestContactFields {
  return { guestName: guest.name, guestEmail: guest.email ?? '', guestPhone: maskPhone(stripCountryCode(guest.phone)) };
}

// Fills the empty contact fields from the logged guest.
export function prefillFromGuest<TValues extends GuestContactFields>(params: { readonly values: TValues; readonly guest: GuestMe | undefined }): TValues {
  const { values, guest } = params;
  if (guest === undefined) return values;
  const own = ownContactOf(guest);
  return {
    ...values,
    guestName: values.guestName === '' ? own.guestName : values.guestName,
    guestEmail: values.guestEmail === '' ? own.guestEmail : values.guestEmail,
    guestPhone: values.guestPhone === '' ? own.guestPhone : values.guestPhone,
  };
}

// The reverse, for a draft: what the account already provides is not worth keeping.
export function blankGuestOwnData<TValues extends GuestContactFields>(params: { readonly values: TValues; readonly guest: GuestMe | undefined }): TValues {
  const { values, guest } = params;
  if (guest === undefined) return values;
  const own = ownContactOf(guest);
  return {
    ...values,
    guestName: values.guestName === own.guestName ? '' : values.guestName,
    guestEmail: values.guestEmail === own.guestEmail ? '' : values.guestEmail,
    guestPhone: values.guestPhone === own.guestPhone ? '' : values.guestPhone,
  };
}
