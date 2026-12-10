// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The public site is the only channel whose callers are anonymous, so its refusals must read the same for every case.
import { QUOTE_CHANNEL } from './paymentTerms';

export function isPublicChannel(channel: string): boolean {
  return channel === QUOTE_CHANNEL.SITE;
}
