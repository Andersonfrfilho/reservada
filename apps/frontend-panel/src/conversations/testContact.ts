// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sendSimulatorInbound } from '@/api/conversationsApi';

const TEST_AREA_PREFIX = '0559';
const RANDOM_DIGITS = 9;
const FIRST_MESSAGE = 'Oi';
const TEST_NAME = 'Cliente de teste';

// A leading 0 marks the simulator contact (no real wa_id starts with it); each new test opens its own conversation.
export async function startTestConversation(): Promise<void> {
  const digits = Array.from(crypto.getRandomValues(new Uint8Array(RANDOM_DIGITS)), (value) => String(value % 10)).join('');
  await sendSimulatorInbound({ command: { kind: 'text', from: `${TEST_AREA_PREFIX}${digits}`, text: FIRST_MESSAGE }, profileName: TEST_NAME });
}
