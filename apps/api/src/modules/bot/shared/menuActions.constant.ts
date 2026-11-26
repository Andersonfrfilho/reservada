// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const MENU_OPTION_ACTION = {
  LODGING_PACKAGES: 'lodging_packages',
  EVENT_PACKAGES: 'event_packages',
  RESTAURANT_MENU: 'restaurant_menu',
  ADVANCE_ORDER: 'advance_order',
  RESERVATION_REQUEST: 'reservation_request',
  SITE_LINK: 'site_link',
  FAQ: 'faq',
  HUMAN: 'human',
  TEXT_REPLY: 'text_reply',
} as const;
export type MenuOptionAction = (typeof MENU_OPTION_ACTION)[keyof typeof MENU_OPTION_ACTION];
export const MENU_OPTION_ACTIONS = Object.values(MENU_OPTION_ACTION);

export const WHATSAPP_CHOICE_LIMIT = {
  BUTTONS: 3,
  BUTTON_TITLE: 20,
  LIST_ROWS: 10,
  LIST_ROW_TITLE: 24,
  LIST_ROW_DESCRIPTION: 72,
  LIST_BUTTON_TEXT: 20,
  BODY: 1024,
} as const;

export const FALLBACK_LIMIT_BEFORE_HANDOFF = 2;
