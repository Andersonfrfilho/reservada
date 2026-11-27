// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { DEMO_PHONE_DIGITS_PATTERN } from '@/infra/database/demoData/demoData.constant';

const DEMO_PHONE = new RegExp(DEMO_PHONE_DIGITS_PATTERN);

// Demo data is fictional and must never reach a mailbox, nor leave rows the demo clear cannot find.
export function isDemoPhoneNumber(phone: string): boolean {
  return DEMO_PHONE.test(phone.replace(/\D/g, ''));
}
