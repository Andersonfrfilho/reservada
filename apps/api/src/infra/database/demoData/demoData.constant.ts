// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Every demo phone is fictional (area code 00 does not exist) and carries this marker, so the clear step finds exactly what the seed made.
export const DEMO_PHONE_DIGITS_PATTERN = '^0?5500900003[0-9]{3}$';
export const DEMO_PHONE_PREFIX = '5500900003';
export const DEMO_EMAIL_DOMAIN = 'exemplo.test';
export const DEMO_NOTIFICATION_DEDUPE_PREFIX = 'demo:';
export const PREVIEW_PREFIX = '0';
export const SIMULATOR_WHATSAPP_MODE = 'simulator';
export const LOCAL_IP = '127.0.0.1';

// Community authors take phones after the 35 customers/callers, still inside the demo pattern.
export const DEMO_COMMUNITY_FIRST_PHONE_NUMBER = 36;
export const DEMO_CUSTOMER_COUNT = 20;
export const DEMO_CONVERSATION_COUNT = 15;
export const SECONDS_BETWEEN_MESSAGES = 40;
export const MILLISECONDS_PER_HOUR = 3_600_000;
export const MILLISECONDS_PER_DAY = 24 * MILLISECONDS_PER_HOUR;

export const DEMO_FIRST_NAMES = [
  'Lívia', 'Rafael', 'Camila', 'Bruno', 'Helena', 'Tiago', 'Valéria', 'Otávio', 'Renata', 'Gustavo',
  'Paula', 'Henrique', 'Isadora', 'Murilo', 'Beatriz', 'Caio', 'Luana', 'Felipe', 'Amanda', 'Diego',
  'Sabrina', 'Leandro', 'Fabiana', 'Marcelo', 'Patrícia', 'Vinícius', 'Tatiana', 'Rodrigo', 'Joana', 'Eduardo',
  'Mariana', 'Alexandre', 'Cíntia', 'Davi', 'Elisa',
] as const;
export const DEMO_SURNAME = 'Exemplo';
