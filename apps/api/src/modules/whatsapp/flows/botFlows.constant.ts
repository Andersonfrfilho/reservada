// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const FLOW_KEY = {
  MAIN: 'main',
  MENU: 'menu',
  ANYTHING_ELSE: 'anything_else',
  RELEASED: 'released',
  FAQ: 'faq',
  LODGING: 'lodging',
  EVENTS: 'events',
  RESTAURANT: 'restaurant',
  ORDER: 'order',
  RESERVATION: 'reservation',
  TABLE: 'table',
  MENU_ENTRY: 'menu_entry',
  MENU_GUEST: 'menu_guest',
  MY_RESERVATION: 'my_reservation',
  LANGUAGE: 'language',
  LANGUAGE_CHANGED: 'language_changed',
  HUMAN_REQUEST: 'human_request',
} as const;

export const FLOW_ACTION = {
  SET_CONTEXT: 'set_context',
  // Same key as the SDK's `FLOW_ACTION_KIND.SEND_STICKER`, which only exists from the next contracts release.
  SEND_WELCOME_STICKER: 'send_sticker',
  CHECK_OPTIONS: 'check_options',
  CHECK_TEXT_LENGTH: 'check_text_length',
  NORMALIZE_ORDER_TIME: 'normalize_order_time',
  DESCRIBE_PACKAGE: 'describe_package',
  DESCRIBE_NO_FIT: 'describe_no_fit',
  DESCRIBE_NO_DATES: 'describe_no_dates',
  SEND_PACKAGE_PHOTO: 'send_package_photo',
  DESCRIBE_MENU_CATEGORY: 'describe_menu_category',
  LOAD_FAQ_ANSWER: 'load_faq_answer',
  START_ORDER: 'start_order',
  PREPARE_QUANTITY: 'prepare_quantity',
  ADD_ORDER_ITEM: 'add_order_item',
  RESOLVE_ORDER_NAME: 'resolve_order_name',
  BUILD_ORDER_SUMMARY: 'build_order_summary',
  CREATE_ADVANCE_ORDER: 'create_advance_order',
  START_PACKAGE_SEARCH: 'start_package_search',
  START_RESERVATION: 'start_reservation',
  ROUTE_RESERVATION_KIND: 'route_reservation_kind',
  SET_RESERVATION_PACKAGE: 'set_reservation_package',
  PREPARE_GUEST_NAME: 'prepare_guest_name',
  USE_PROFILE_NAME: 'use_profile_name',
  BUILD_RESERVATION_SUMMARY: 'build_reservation_summary',
  CREATE_RESERVATION_REQUEST: 'create_reservation_request',
  APPLY_FIXED_LENGTH: 'apply_fixed_length',
  CHECK_WEEKEND_OPTIONS: 'check_weekend_options',
  APPLY_WEEKEND_PICK: 'apply_weekend_pick',
  APPLY_PENDING_CHECKOUT: 'apply_pending_checkout',
  CHECK_PRICE_OPTIONS: 'check_price_options',
  CHECK_COUPON_OFFER: 'check_coupon_offer',
  CHECK_ON_CALL: 'check_on_call',
  APPLY_COUPON: 'apply_coupon',
  CHECK_COUPON_USED: 'check_coupon_used',
  DESCRIBE_DATE: 'describe_date',
  RESOLVE_PEOPLE: 'resolve_people',
  RESOLVE_CHILDREN: 'resolve_children',
  CHECK_BABIES: 'check_babies',
  CHECK_ADDONS: 'check_addons',
  CHECK_WELCOME_SURPRISE: 'check_welcome_surprise',
  SET_ADDON: 'set_addon',
  SET_CRIBS: 'set_cribs',
  SETTLE_PARTY: 'settle_party',
  PARSE_CHILD_AGES: 'parse_child_ages',
  LOAD_LOCATION: 'load_location',
  CHECK_TABLE_OFFER: 'check_table_offer',
  CHECK_MEALS_OFFER: 'check_meals_offer',
  CHECK_PAYMENT_METHODS: 'check_payment_methods',
  START_TABLE_BOOKING: 'start_table_booking',
  CHECK_TABLE_TIME: 'check_table_time',
  BUILD_TABLE_TIMES_HINT: 'build_table_times_hint',
  RESOLVE_TABLE_NAME: 'resolve_table_name',
  BUILD_TABLE_SUMMARY: 'build_table_summary',
  CREATE_TABLE_BOOKING: 'create_table_booking',
  CHECK_MY_RESERVATIONS: 'check_my_reservations',
  LOAD_MY_RESERVATION: 'load_my_reservation',
  PREPARE_MY_COMPANIONS_LINK: 'prepare_my_companions_link',
  PREPARE_STAY_ORDER: 'prepare_stay_order',
  START_MY_RESCHEDULE: 'start_my_reschedule',
  CHECK_MY_RESCHEDULE_SLOT: 'check_my_reschedule_slot',
  APPLY_MY_RESCHEDULE: 'apply_my_reschedule',
  RESOLVE_GUEST_EMAIL: 'resolve_guest_email',
  RESOLVE_CONTACT_PHONE: 'resolve_contact_phone',
  CHECK_CONTACT_PHONE: 'check_contact_phone',
  CHECK_GUEST_EMAIL: 'check_guest_email',
  REQUIRE_SITE_CHAT_EMAIL: 'require_site_chat_email',
} as const;

export const CHOICE_PROVIDER = {
  LODGING_PACKAGES: 'lodging_packages',
  EVENT_PACKAGES: 'event_packages',
  RESERVATION_PACKAGES: 'reservation_packages',
  PRICE_OPTIONS: 'price_options',
  RESERVATION_WEEKENDS: 'reservation_weekends',
  MENU_CATEGORIES: 'menu_categories',
  ORDER_CATEGORIES: 'order_categories',
  ORDER_ITEMS: 'order_items',
  FAQ_QUESTIONS: 'faq_questions',
  PEOPLE_COUNTS: 'people_counts',
  CHILDREN_COUNTS: 'children_counts',
  TABLE_DAYS: 'table_days',
  MY_RESERVATIONS: 'my_reservations',
  STAY_ORDER_DAYS: 'stay_order_days',
  ADDON_OFFERS: 'addon_offers',
} as const;

// Context keys the panel's summary card reads (conversationSummary.ts in the panel) keep these exact names.
export const CONTEXT_KEY = {
  WELCOMED: 'welcomed',
  PACKAGE_ID: 'packageId',
  WEEKEND_PICK: 'weekendPick',
  PACKAGE_NAME: 'packageName',
  PACKAGE_DETAILS: 'packageDetails',
  RESERVATION_KIND: 'reservationKind',
  RESERVATION_PRESET: 'reservationPreset',
  CHECK_IN: 'checkIn',
  CHECK_OUT: 'checkOut',
  GUESTS: 'guests',
  ADULTS: 'adults',
  CHILDREN: 'children',
  CHILDREN_AGES: 'childrenAges',
  CHILDREN_AGES_TEXT: 'childrenAgesText',
  CHILDREN_MONTHS: 'childrenMonths',
  CRIBS_NEEDED: 'cribsNeeded',
  CRIB_ANSWER: 'cribAnswer',
  CRIB_QUESTION: 'cribQuestion',
  OCCASION_KIND: 'occasionKind',
  OCCASION_NOTE: 'occasionNote',
  ADDON_QUESTION: 'addonQuestion',
  ADDON_CHOICE: 'addonChoice',
  ADDON_IDS: 'addonIds',
  ADDON_LABEL: 'addonLabel',
  PRICE_OPTION: 'priceOption',
  PRICE_STEP: 'priceStep',
  HAS_PET: 'hasPet',
  COUPON_CODE: 'couponCode',
  ON_CALL_URL: 'onCallUrl',
  COUPON_ASKED: 'couponAsked',
  COUPON_USED: 'couponUsed',
  GUEST_NAME: 'guestName',
  NAME_BUTTON_TITLE: 'nameButtonTitle',
  NOTES: 'notes',
  RESERVATION_RECEIPT: 'reservationReceipt',
  ORDER_RECEIPT: 'orderReceipt',
  RESERVATION_CODE: 'reservationCode',
  MENU_CATEGORY: 'menuCategory',
  MENU_CATEGORY_TEXT: 'menuCategoryText',
  ORDER_DATE: 'orderDate',
  ORDER_TIME: 'orderTime',
  PEOPLE: 'people',
  ORDER_CATEGORY: 'orderCategory',
  ORDER_ITEM_ID: 'orderItemId',
  ORDER_ITEM_NAME: 'orderItemName',
  ORDER_QUANTITY: 'orderQuantity',
  ORDER_ITEMS: 'orderItems',
  ORDER_CUSTOMER_NAME: 'orderCustomerName',
  ORDER_CODE: 'orderCode',
  INVALID_COUNT: 'invalidCount',
  CHECK_PASSED: 'checkPassed',
  PRESET_APPLIED: 'presetApplied',
  DATES_KNOWN: 'datesKnown',
  FAQ_ID: 'faqId',
  FAQ_ANSWER: 'faqAnswer',
  FAQ_IS_LOCATION: 'faqIsLocation',
  DATE_CONFIRMATION: 'dateConfirmation',
  PENDING_CHECKOUT_NOTE: 'pendingCheckOutNote',
  PEOPLE_ERROR: 'peopleError',
  PARTY_ACK: 'partyAck',
  PACKAGE_URL: 'packageUrl',
  TABLE_OFFERED: 'tableOffered',
  TABLE_STAY_DAYS: 'tableStayDays',
  TABLE_DATE: 'tableDate',
  TABLE_TIME: 'tableTime',
  TABLE_PEOPLE: 'tablePeople',
  TABLE_ADULTS: 'tableAdults',
  TABLE_CHILDREN: 'tableChildren',
  TABLE_CHILDREN_AGES: 'tableChildrenAges',
  TABLE_CHILDREN_AGES_TEXT: 'tableChildrenAgesText',
  TABLE_CHILDREN_MONTHS: 'tableChildrenMonths',
  TABLE_CRIBS_NEEDED: 'tableCribsNeeded',
  TABLE_CRIB_ANSWER: 'tableCribAnswer',
  TABLE_CODE: 'tableCode',
  TABLE_ERROR: 'tableError',
  TABLE_TIMES_HINT: 'tableTimesHint',
  RESERVATION_CLAIM_URL: 'reservationClaimUrl',
  LOCATION_LATITUDE: 'locationLatitude',
  LOCATION_LONGITUDE: 'locationLongitude',
  LOCATION_NAME: 'locationName',
  LOCATION_ADDRESS: 'locationAddress',
  MY_RESERVATION_COUNT: 'myReservationCount',
  MY_RESERVATION_SINGLE: 'myReservationSingle',
  MY_RESERVATION_CODE: 'myReservationCode',
  MY_RESERVATION_KIND: 'myReservationKind',
  MY_RESERVATION_IS_CONFIRMED: 'myReservationIsConfirmed',
  MY_RESERVATION_SUMMARY: 'myReservationSummary',
  MY_RESERVATION_ACCOUNT_URL: 'myReservationAccountUrl',
  MY_RESCHEDULE_ERROR: 'myRescheduleError',
  ORDER_ERROR: 'orderError',
  MY_RESCHEDULE_SUMMARY: 'myRescheduleSummary',
  ORDER_STAY_PRESET: 'orderStayPreset',
  ORDER_STAY_ACTIVE: 'orderStayActive',
  ORDER_STAY_DAYS: 'orderStayDays',
  ORDER_RESERVATION_ID: 'orderReservationId',
  GUEST_EMAIL: 'guestEmail',
  // The WhatsApp typed in the site chat (digits with 55); in WhatsApp itself the sender's number is the phone.
  CONTACT_PHONE: 'contactPhone',
  ACCOUNT_LINKED: 'accountLinked',
  // The paid pre-reservation's charge, read right after the hold: the Pix copy-and-paste or the card link, and the security deposit the guest still has to accept.
  PAYMENT_PIX_CODE: 'paymentPixCode',
  PAYMENT_CARD_URL: 'paymentCardUrl',
  PAYMENT_PAGE_URL: 'paymentPageUrl',
  HAS_PAYMENT_PIX: 'hasPaymentPix',
  HAS_PAYMENT_CARD: 'hasPaymentCard',
  HAS_SECURITY_DEPOSIT: 'hasSecurityDeposit',
  HAS_PAYMENT_PENDING: 'hasPaymentPending',
  // The way the guest picked to pay the paid pre-reservation (pix | card | boleto), and whether boleto fits this stay.
  PAYMENT_METHOD_CHOICE: 'paymentMethodChoice',
  HAS_BOLETO_OPTION: 'hasBoletoOption',
  HAS_CARD_OPTION: 'hasCardOption',
  HAS_PAYMENT_BOLETO: 'hasPaymentBoleto',
  // The deposit text, rendered by the action with its amount (Robô > Textos, "Pré-reserva: termo de caução").
  SECURITY_DEPOSIT_TEXT: 'securityDepositText',
  GUEST_EMAIL_ASKED: 'guestEmailAsked',
} as const;

export const NODE = {
  HANDOFF: 'handoff',
  SITE_LINK_PREFIX: 'site_link_',
  FAQ_ENTRY_PREFIX: 'faq_entry_',
} as const;

export const NAV_OPTION = {
  MENU: ['menu', '📋 Ver menu'],
  HUMAN: ['human', '🙋 Chamar a equipe'],
  FAQ: ['faq', '❓ Outras dúvidas'],
  SEE_OTHER_OPTIONS: ['other_options', '🔁 Ver outras opções'],
  THANKS: ['thanks', '👋 Não, obrigado'],
  CONFIRM: ['confirm', '✅ Confirmar'],
  FIX: ['fix', '✏️ Corrigir'],
  BACK_TO_SUMMARY: ['back', '↩️ Voltar ao resumo'],
  CANCEL: ['cancel', '❌ Cancelar'],
  RESTART: ['restart', '✏️ Recomeçar'],
  SKIP: ['skip', '⏭️ Sem observação'],
  SKIP_EMAIL: ['skip', '⏭️ Pular'],
  EMAIL: ['email', '✉️ E-mail'],
  MY_RESERVATION: ['my_reservation', '🧳 Minha reserva'],
  LANGUAGE: ['language', '🌐 Language / Idioma'],
} as const satisfies Record<string, readonly [string, string]>;

// Site page that lists the catalog; the full URL comes from PUBLIC_BASE_URL.
export const CATALOG_PATH = '/produtos';
export const MENU_PATH = '/cardapio';
export const GUEST_AREA_PATH = '/conta';
export const MAXIMUM_GUESTS = 500;

// Where each flow keeps who is coming: adults and children asked apart, one age per child, and the total the rest of the flow reads.
export const PARTY_CONTEXT = {
  RESERVATION: { adults: CONTEXT_KEY.ADULTS, children: CONTEXT_KEY.CHILDREN, ages: CONTEXT_KEY.CHILDREN_AGES, agesText: CONTEXT_KEY.CHILDREN_AGES_TEXT, months: CONTEXT_KEY.CHILDREN_MONTHS, cribs: CONTEXT_KEY.CRIBS_NEEDED, cribAnswer: CONTEXT_KEY.CRIB_ANSWER, total: CONTEXT_KEY.GUESTS },
  TABLE: { adults: CONTEXT_KEY.TABLE_ADULTS, children: CONTEXT_KEY.TABLE_CHILDREN, ages: CONTEXT_KEY.TABLE_CHILDREN_AGES, agesText: CONTEXT_KEY.TABLE_CHILDREN_AGES_TEXT, months: CONTEXT_KEY.TABLE_CHILDREN_MONTHS, cribs: CONTEXT_KEY.TABLE_CRIBS_NEEDED, cribAnswer: CONTEXT_KEY.TABLE_CRIB_ANSWER, total: CONTEXT_KEY.TABLE_PEOPLE },
} as const;
export type PartyContext = (typeof PARTY_CONTEXT)[keyof typeof PARTY_CONTEXT];
// Link button labels (WhatsApp allows 20 characters).
export const LINK_BUTTON = { SITE: 'Ver no site', MENU: 'Ver cardápio', PACKAGE: 'Ver fotos e detalhes', RESERVATION: 'Acompanhar reserva', DIRECTIONS: 'Como chegar', MY_ACCOUNT: 'Minha área', ON_CALL: 'Falar no WhatsApp', PAY_CARD: 'Pagar com cartão', PAY_BOLETO: 'Gerar boleto', ACCEPT_TERM: 'Ler e aceitar' } as const;
// Shortcut rows of "quantas pessoas": 1 to 6, then a range and "more than", each of the last two asking the exact number.
export const PEOPLE_CHOICE = { RANGE_ID: 'range_7_10', MORE_ID: 'more_than_10', RANGE_MINIMUM: 7, RANGE_MAXIMUM: 10 } as const;

// Commands in the four languages the robot speaks (Portuguese, English, Spanish, Chinese).
export const HANDOFF_KEYWORDS = ['atendente', 'humano', 'humana', 'human', 'agent', 'representative', 'staff', 'agente', '人工', '客服', '真人'];
// Matched as whole words anywhere in the message ("quero falar com uma pessoa"): asking for a person always reaches the handoff.
export const HANDOFF_PHRASES = [
  'atendente', 'humano', 'humana', 'falar com uma pessoa', 'falar com pessoa', 'falar com alguem', 'falar com a equipe', 'falar com o pessoal', 'pessoa de verdade', 'ser humano',
  'talk to a person', 'talk to someone', 'speak to a person', 'speak to someone', 'real person', 'talk to the team', 'hablar con una persona', 'hablar con alguien', 'hablar con el equipo', 'persona real', '转人工', '找人工', '联系团队',
];
// Whole-word "no" / "yes" answers to a yes-or-no question asked with buttons ("Não", "nao quero", "no thanks", "好的"): the menu matcher normalises accents and case.
export const NO_KEYWORDS = ['nao', 'nao quero', 'nao obrigado', 'nao obrigada', 'nao precisa', 'nada', 'no', 'no thanks', 'nope', 'no gracias', '不', '不用', '不要', '不需要'];
export const YES_KEYWORDS = ['sim', 'quero', 'pode', 'yes', 'yeah', 'si', 'claro', '是', '好', '好的', '要'];
export const RESTART_KEYWORDS = ['menu', 'inicio', 'comecar', 'recomecar', 'opcoes', 'start', 'options', 'home', 'opciones', 'comenzar', '菜单', '开始', '选项'];
// Global commands match only when the whole message is the command ("quero sair para jantar" is just a sentence).
export const CANCEL_KEYWORDS = ['sair', 'cancelar', 'encerrar', 'parar', 'cancel', 'exit', 'quit', 'stop', 'salir', '取消', '退出'];
export const BACK_KEYWORDS = ['voltar', 'back', 'volver', '返回'];
export const GREETING_KEYWORDS = [
  'oi', 'ola', 'bom dia', 'boa tarde', 'boa noite', 'hi', 'hello', 'hey', 'good morning', 'good afternoon', 'good evening',
  'hola', 'buenos dias', 'buenas tardes', 'buenas noches', '你好', '您好', '早上好', '下午好', '晚上好',
];

// Third wrong answer in a row calls a person (two warnings first), for the runner's questions and the app's own checks.
export const MAXIMUM_INVALID_ANSWERS = 3;

// SDK defaults made explicit. A timeout is not retried: Meta may have accepted the message and the Cloud API has no idempotency key.
export const SEND_RETRY = { maxAttempts: 3, baseDelayMs: 500, maxDelayMs: 5000 } as const;

// Nodes that ask a stay arrival (a departure typed with it is taken too) and the other date questions of the robot.
export const STAY_ARRIVAL_NODES: ReadonlySet<string> = new Set(['weekend', 'checkin', 'fix_checkin', 'rs_checkin']);
export const STAY_DEPARTURE_NODES: ReadonlySet<string> = new Set(['checkout', 'fix_checkout', 'rs_checkout']);
export const SINGLE_DATE_NODES: ReadonlySet<string> = new Set(['event_date', 'fix_event_date']);
export const DATE_QUESTION_NODES: ReadonlySet<string> = new Set([...STAY_ARRIVAL_NODES, ...SINGLE_DATE_NODES, 'checkout', 'fix_checkout', 'rs_checkout']);
