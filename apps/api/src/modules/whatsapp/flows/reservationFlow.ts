// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION, FLOW_KEY, LINK_BUTTON, NAV_OPTION, NODE, PARTY_CONTEXT } from './botFlows.constant';
import {
  actionNode, checkNode, choiceNode, conditionNode, ctaUrlNode, dateConfirmationNodes, dynamicChoiceNode, handoffNode, locationNodes, messageNode, pendingCheckOutNodes, questionNode, setContextNode, textLengthGuardNodes, type BotFlowGraph, type BotTexts,
} from './flowNodes';
import { MAXIMUM_NAME_LENGTH, MAXIMUM_NOTES_LENGTH } from './actionInputs';
import { ANYTHING_ELSE, flowTarget } from './frontDeskFlows';
import { MAXIMUM_OCCASION_NOTE } from '@/shared/booking/welcome';
import { emailQuestionNodes } from './emailNodes';
import { partyQuestionNodes } from './partyNodes';

const EVENT_WORDS = ['festa', 'casamento', 'aniversario', 'confraternizacao'];
const LODGING_WORDS = ['casa', 'chale', 'pernoite', 'fim de semana'];
const summaryText = (intro: string): string => [intro, '', `{{${CONTEXT_KEY.RESERVATION_RECEIPT}}}`].join('\n');

function kindKeywordRoutes(): Record<string, string> {
  return {
    ...Object.fromEntries(EVENT_WORDS.map((word) => [word, 'kind_event'])),
    ...Object.fromEntries(LODGING_WORDS.map((word) => [word, 'kind_lodging'])),
  };
}

// Packages priced by profile: manual profiles ask "Qual opção?"; profiles with match rules are chosen from the adults and children
// (asking about a pet only when a pet profile fits), and a party no profile takes can change the people or call the team.
// Payment buttons of the paid pre-reservation (WhatsApp button title ≤ 20 characters, emoji included).
const PAY_OPTION = { PIX: ['pix', '💠 Pix'], CARD: ['card', '💳 Cartão de crédito'], BOLETO: ['boleto', '🧾 Boleto'] } as const;

function priceProfileNodes(params: { readonly prefix: string; readonly texts: BotTexts; readonly peopleNode: string; readonly next: string }): BotFlowGraph['nodes'] {
  const { prefix, texts, next } = params;
  const step = (name: string) => `${prefix}price_${name}`;
  const isStep = (id: string, value: string, whenTrue: string, whenFalse: string) =>
    conditionNode({ id, contextKey: CONTEXT_KEY.PRICE_STEP, value, whenTrue, whenFalse });
  return {
    [step('start')]: setContextNode({ id: step('start'), values: { [CONTEXT_KEY.HAS_PET]: null }, next: step('check') }),
    [step('check')]: actionNode({ id: step('check'), kind: FLOW_ACTION.CHECK_PRICE_OPTIONS, next: step('is_manual') }),
    [step('is_manual')]: isStep(step('is_manual'), 'manual', step('option'), step('is_pet')),
    [step('option')]: dynamicChoiceNode({
      id: step('option'), provider: CHOICE_PROVIDER.PRICE_OPTIONS, contextKey: CONTEXT_KEY.PRICE_OPTION, question: texts.price_option_question,
      listButtonLabel: 'Ver opções', fallback: texts.fallback, next,
    }),
    [step('is_pet')]: isStep(step('is_pet'), 'pet', step('pet'), step('is_no_match')),
    [step('pet')]: choiceNode({
      id: step('pet'), question: texts.price_pet_question, options: [['yes', '🐾 Sim'], ['no', 'Não']], contextKey: CONTEXT_KEY.HAS_PET,
      byAnswer: { yes: step('check'), no: step('check') }, fallback: texts.fallback,
    }),
    [step('is_no_match')]: isStep(step('is_no_match'), 'no_match', step('no_match'), next),
    [step('no_match')]: choiceNode({
      id: step('no_match'), question: texts.price_no_match, options: [['people', '👥 Mudar pessoas'], ['staff', '🙋 Falar com a equipe']],
      byAnswer: { people: params.peopleNode, staff: NODE.HANDOFF }, fallback: texts.fallback,
    }),
  };
}

export function buildReservationFlow(texts: BotTexts): BotFlowGraph {
  const kindNext = 'route_kind';
  return {
    key: FLOW_KEY.RESERVATION, label: 'Pedido de reserva', startNodeId: 'start',
    nodes: {
      start: actionNode({ id: 'start', kind: FLOW_ACTION.START_RESERVATION, message: texts.reservation_intro, next: 'has_preset' }),
      has_preset: conditionNode({
        id: 'has_preset', contextKey: CONTEXT_KEY.PRESET_APPLIED, value: 'true', whenTrue: 'has_dates', whenFalse: 'kind',
      }),
      // Dates and people already answered before the package list are not asked again.
      has_dates: conditionNode({
        id: 'has_dates', contextKey: CONTEXT_KEY.DATES_KNOWN, value: 'true', whenTrue: 'price_start', whenFalse: 'date_by_kind',
      }),
      kind: choiceNode({
        id: 'kind', question: texts.reservation_ask_kind, options: [['lodging', '🏡 Hospedagem'], ['event', '🎉 Evento']],
        contextKey: CONTEXT_KEY.RESERVATION_KIND, byAnswer: { lodging: kindNext, event: kindNext }, byKeyword: kindKeywordRoutes(), fallback: texts.fallback,
      }),
      kind_event: setContextNode({ id: 'kind_event', values: { [CONTEXT_KEY.RESERVATION_KIND]: 'event' }, next: kindNext }),
      kind_lodging: setContextNode({ id: 'kind_lodging', values: { [CONTEXT_KEY.RESERVATION_KIND]: 'lodging' }, next: kindNext }),
      route_kind: actionNode({ id: 'route_kind', kind: FLOW_ACTION.ROUTE_RESERVATION_KIND, next: 'has_packages' }),
      has_packages: checkNode({ id: 'has_packages', whenPassed: 'package', whenFailed: 'date_by_kind' }),
      package: dynamicChoiceNode({
        id: 'package', provider: CHOICE_PROVIDER.RESERVATION_PACKAGES, contextKey: CONTEXT_KEY.PACKAGE_ID, question: texts.reservation_ask_package,
        listButtonLabel: 'Ver pacotes', fallback: texts.fallback, next: 'set_package',
      }),
      set_package: actionNode({ id: 'set_package', kind: FLOW_ACTION.SET_RESERVATION_PACKAGE, next: 'date_by_kind' }),
      date_by_kind: conditionNode({
        id: 'date_by_kind', contextKey: CONTEXT_KEY.RESERVATION_KIND, value: 'event', whenTrue: 'event_date', whenFalse: 'weekend_check',
      }),
      // Lodging with a known package: offer its next free weekends (and "Outra data") before typing a date.
      weekend_check: actionNode({ id: 'weekend_check', kind: FLOW_ACTION.CHECK_WEEKEND_OPTIONS, next: 'weekend_has' }),
      weekend_has: checkNode({ id: 'weekend_has', whenPassed: 'weekend', whenFailed: 'checkin' }),
      weekend: dynamicChoiceNode({
        id: 'weekend', provider: CHOICE_PROVIDER.RESERVATION_WEEKENDS, contextKey: CONTEXT_KEY.WEEKEND_PICK, question: texts.reservation_ask_weekend,
        listButtonLabel: 'Ver datas', fallback: texts.fallback, next: 'weekend_apply',
        unmatchedChoice: 'default', matchByPosition: false,
      }),
      weekend_apply: actionNode({ id: 'weekend_apply', kind: FLOW_ACTION.APPLY_WEEKEND_PICK, next: 'weekend_applied' }),
      weekend_applied: checkNode({ id: 'weekend_applied', whenPassed: 'checkin_confirm', whenFailed: 'weekend_note' }),
      weekend_note: messageNode({ id: 'weekend_note', text: `{{${CONTEXT_KEY.PENDING_CHECKOUT_NOTE}}}`, next: 'checkin' }),
      checkin: questionNode({
        id: 'checkin', questionType: 'date', contextKey: CONTEXT_KEY.CHECK_IN, question: texts.reservation_ask_checkin,
        validation: { minDate: 'today' }, next: 'checkin_confirm',
      }),
      ...dateConfirmationNodes({ id: 'checkin', role: 'checkIn', contextKey: CONTEXT_KEY.CHECK_IN, next: 'checkin_pending' }),
      ...pendingCheckOutNodes({ id: 'checkin', passedNext: 'checkout_confirm', failedNext: 'fixed_length' }),
      // A package of fixed length (Friday → Sunday) sets the departure itself.
      fixed_length: actionNode({ id: 'fixed_length', kind: FLOW_ACTION.APPLY_FIXED_LENGTH, next: 'fixed_length_ok' }),
      fixed_length_ok: checkNode({ id: 'fixed_length_ok', whenPassed: 'guests', whenFailed: 'checkout' }),
      checkout: questionNode({
        id: 'checkout', questionType: 'date', contextKey: CONTEXT_KEY.CHECK_OUT, question: texts.reservation_ask_checkout,
        validation: { minDate: 'today', afterContextKey: CONTEXT_KEY.CHECK_IN }, next: 'checkout_confirm',
      }),
      ...dateConfirmationNodes({ id: 'checkout', role: 'checkOut', contextKey: CONTEXT_KEY.CHECK_OUT, next: 'guests' }),
      event_date: questionNode({
        id: 'event_date', questionType: 'date', contextKey: CONTEXT_KEY.CHECK_IN, question: texts.reservation_ask_event_date,
        validation: { minDate: 'today' }, next: 'event_date_confirm',
      }),
      ...dateConfirmationNodes({ id: 'event_date', role: 'event', contextKey: CONTEXT_KEY.CHECK_IN, next: 'guests' }),
      ...partyQuestionNodes({ id: 'guests', texts, keys: PARTY_CONTEXT.RESERVATION, category: 'reservation', hasCribQuestion: true, next: 'price_start' }),
      ...priceProfileNodes({ prefix: '', texts, peopleNode: 'guests', next: 'prepare_name' }),
      prepare_name: actionNode({ id: 'prepare_name', kind: FLOW_ACTION.PREPARE_GUEST_NAME, next: 'name_known' }),
      name_known: checkNode({ id: 'name_known', whenPassed: 'name', whenFailed: 'name_typed' }),
      name: choiceNode({
        id: 'name', question: `${texts.reservation_ask_name} ${texts.reservation_name_hint}`,
        options: [['profile', `✅ {{${CONTEXT_KEY.NAME_BUTTON_TITLE}}}`]], contextKey: CONTEXT_KEY.GUEST_NAME, acceptsFreeText: true,
        byAnswer: { profile: 'use_profile_name' }, defaultNext: 'name_length', fallback: texts.fallback,
      }),
      ...textLengthGuardNodes({
        id: 'name_length', contextKey: CONTEXT_KEY.GUEST_NAME, maximum: MAXIMUM_NAME_LENGTH, text: texts.text_too_long, whenPassed: 'email', askAgain: 'name',
      }),
      use_profile_name: actionNode({ id: 'use_profile_name', kind: FLOW_ACTION.USE_PROFILE_NAME, next: 'profile_ok' }),
      profile_ok: checkNode({ id: 'profile_ok', whenPassed: 'email', whenFailed: 'name_typed' }),
      name_typed: questionNode({
        id: 'name_typed', questionType: 'text', contextKey: CONTEXT_KEY.GUEST_NAME, question: texts.reservation_ask_name,
        validation: { minLength: 2, maxLength: 120 }, next: 'email',
      }),
      // Optional: the confirmation and the invitation to the guest area go there; skipped when the phone already has an address on file.
      ...emailQuestionNodes({ id: 'email', texts, next: 'notes' }),
      notes: choiceNode({
        id: 'notes', question: texts.reservation_ask_notes, options: [NAV_OPTION.SKIP], contextKey: CONTEXT_KEY.NOTES, acceptsFreeText: true,
        byAnswer: { skip: 'skip_notes' }, defaultNext: 'notes_length', fallback: texts.fallback,
      }),
      ...textLengthGuardNodes({
        id: 'notes_length', contextKey: CONTEXT_KEY.NOTES, maximum: MAXIMUM_NOTES_LENGTH, text: texts.text_too_long, whenPassed: 'welcome_check', askAgain: 'notes',
      }),
      skip_notes: setContextNode({ id: 'skip_notes', values: { [CONTEXT_KEY.NOTES]: null }, next: 'welcome_check' }),
      // A company that does not ask for the welcome surprise goes straight on, as if the guest had answered "Não".
      welcome_check: actionNode({ id: 'welcome_check', kind: FLOW_ACTION.CHECK_WELCOME_SURPRISE, next: 'welcome_check_ok' }),
      welcome_check_ok: checkNode({ id: 'welcome_check_ok', whenPassed: 'occasion', whenFailed: 'occasion_none' }),
      // One optional question at the end, for the welcome surprise; "Não" (or anything unrelated to the options) leaves it empty.
      occasion: choiceNode({
        id: 'occasion', question: texts.reservation_ask_occasion, contextKey: CONTEXT_KEY.OCCASION_KIND, fallback: texts.fallback,
        options: [['birthday', '🎂 Aniversário'], ['proposal', '💍 Pedido de casamento'], ['honeymoon', '🌙 Lua de mel'], ['other', '✨ Outro'], ['no', 'Não']],
        byAnswer: { birthday: 'occasion_whose', proposal: 'occasion_clear_note', honeymoon: 'occasion_clear_note', other: 'occasion_other', no: 'occasion_none' },
      }),
      occasion_none: setContextNode({ id: 'occasion_none', values: { [CONTEXT_KEY.OCCASION_KIND]: null, [CONTEXT_KEY.OCCASION_NOTE]: null, [CONTEXT_KEY.ADDON_IDS]: [], [CONTEXT_KEY.ADDON_LABEL]: null }, next: 'coupon_check' }),
      occasion_clear_note: setContextNode({ id: 'occasion_clear_note', values: { [CONTEXT_KEY.OCCASION_NOTE]: null }, next: 'addon_check' }),
      occasion_whose: choiceNode({
        id: 'occasion_whose', question: texts.reservation_ask_occasion_whose, options: [NAV_OPTION.SKIP], contextKey: CONTEXT_KEY.OCCASION_NOTE, acceptsFreeText: true,
        byAnswer: { skip: 'occasion_clear_note' }, defaultNext: 'occasion_note_length', fallback: texts.fallback,
      }),
      occasion_other: questionNode({
        id: 'occasion_other', questionType: 'text', contextKey: CONTEXT_KEY.OCCASION_NOTE, question: texts.reservation_ask_occasion_other,
        validation: { minLength: 2, maxLength: MAXIMUM_OCCASION_NOTE }, next: 'addon_check',
      }),
      ...textLengthGuardNodes({
        id: 'occasion_note_length', contextKey: CONTEXT_KEY.OCCASION_NOTE, maximum: MAXIMUM_OCCASION_NOTE, text: texts.text_too_long, whenPassed: 'addon_check', askAgain: 'occasion_whose',
      }),
      // The company's optional extras tied to this occasion are offered as a list (grouped in the row descriptions); "Não, obrigado" or none to offer goes to the summary.
      addon_check: actionNode({ id: 'addon_check', kind: FLOW_ACTION.CHECK_ADDONS, next: 'addon_check_ok' }),
      addon_check_ok: checkNode({ id: 'addon_check_ok', whenPassed: 'addon_pick', whenFailed: 'coupon_check' }),
      addon_pick: dynamicChoiceNode({
        id: 'addon_pick', provider: CHOICE_PROVIDER.ADDON_OFFERS, contextKey: CONTEXT_KEY.ADDON_CHOICE, question: texts.reservation_ask_addons,
        listButtonLabel: 'Ver opcionais', fallback: texts.fallback, next: 'addon_set',
      }),
      addon_set: actionNode({ id: 'addon_set', kind: FLOW_ACTION.SET_ADDON, next: 'coupon_check' }),
      // Before the summary: an open campaign that asks for a coupon makes the robot ask once; an automatic one applies by itself.
      coupon_check: actionNode({ id: 'coupon_check', kind: FLOW_ACTION.CHECK_COUPON_OFFER, next: 'coupon_check_ok' }),
      coupon_check_ok: checkNode({ id: 'coupon_check_ok', whenPassed: 'build_summary', whenFailed: 'coupon_ask' }),
      coupon_ask: choiceNode({
        id: 'coupon_ask', question: texts.coupon_ask, options: [['yes', '🎟️ Sim'], ['no', 'Não']],
        byAnswer: { yes: 'coupon_code', no: 'coupon_declined' }, fallback: texts.fallback,
      }),
      coupon_declined: setContextNode({ id: 'coupon_declined', values: { [CONTEXT_KEY.COUPON_ASKED]: true, [CONTEXT_KEY.COUPON_CODE]: null }, next: 'build_summary' }),
      coupon_code: questionNode({
        id: 'coupon_code', questionType: 'text', contextKey: CONTEXT_KEY.COUPON_CODE, question: texts.coupon_ask_code, validation: { minLength: 2, maxLength: 40 }, next: 'coupon_apply',
      }),
      coupon_apply: actionNode({ id: 'coupon_apply', kind: FLOW_ACTION.APPLY_COUPON, next: 'coupon_apply_ok' }),
      coupon_apply_ok: checkNode({ id: 'coupon_apply_ok', whenPassed: 'coupon_used_check', whenFailed: 'coupon_invalid' }),
      coupon_used_check: actionNode({ id: 'coupon_used_check', kind: FLOW_ACTION.CHECK_COUPON_USED, next: 'coupon_used_gate' }),
      coupon_used_gate: checkNode({ id: 'coupon_used_gate', whenPassed: 'build_summary', whenFailed: 'coupon_used_notice' }),
      coupon_used_notice: messageNode({ id: 'coupon_used_notice', text: texts.coupon_already_used, next: 'build_summary' }),
      coupon_invalid: choiceNode({
        id: 'coupon_invalid', question: texts.coupon_invalid, options: [['again', '🎟️ Outro código'], ['no', 'Sem cupom']],
        byAnswer: { again: 'coupon_code', no: 'coupon_declined' }, fallback: texts.fallback,
      }),
      build_summary: actionNode({ id: 'build_summary', kind: FLOW_ACTION.BUILD_RESERVATION_SUMMARY, next: 'summary_text' }),
      summary_text: messageNode({ id: 'summary_text', text: summaryText(texts.summary_intro_reservation), next: 'summary_place' }),
      ...locationNodes({ id: 'summary_place', next: 'summary' }),
      summary: choiceNode({
        id: 'summary', question: texts.summary_buttons_question, options: [NAV_OPTION.CONFIRM, NAV_OPTION.FIX, NAV_OPTION.SEE_OTHER_OPTIONS, NAV_OPTION.CANCEL],
        byAnswer: { confirm: 'pay_method_check', fix: 'fix', other_options: 'package', cancel: 'cancelled' }, fallback: texts.fallback,
      }),
      fix: choiceNode({
        id: 'fix', question: texts.summary_fix_question, options: [['dates', '📅 Datas'], ['people', '👥 Pessoas'], ['name', '🙋 Nome'], NAV_OPTION.EMAIL, ['package', '📦 Pacote'], NAV_OPTION.BACK_TO_SUMMARY],
        byAnswer: { dates: 'fix_dates', people: 'fix_guests', name: 'fix_name', email: 'fix_email_ask', package: 'fix_package', back: 'build_summary' }, fallback: texts.fallback,
      }),
      fix_dates: conditionNode({ id: 'fix_dates', contextKey: CONTEXT_KEY.RESERVATION_KIND, value: 'event', whenTrue: 'fix_event_date', whenFalse: 'fix_checkin' }),
      fix_checkin: questionNode({
        id: 'fix_checkin', questionType: 'date', contextKey: CONTEXT_KEY.CHECK_IN, question: texts.reservation_ask_checkin,
        validation: { minDate: 'today' }, next: 'fix_checkin_confirm',
      }),
      ...dateConfirmationNodes({ id: 'fix_checkin', role: 'checkIn', contextKey: CONTEXT_KEY.CHECK_IN, next: 'fix_checkin_pending' }),
      ...pendingCheckOutNodes({ id: 'fix_checkin', passedNext: 'fix_checkout_confirm', failedNext: 'fix_fixed_length' }),
      fix_fixed_length: actionNode({ id: 'fix_fixed_length', kind: FLOW_ACTION.APPLY_FIXED_LENGTH, next: 'fix_fixed_length_ok' }),
      fix_fixed_length_ok: checkNode({ id: 'fix_fixed_length_ok', whenPassed: 'build_summary', whenFailed: 'fix_checkout' }),
      fix_checkout: questionNode({
        id: 'fix_checkout', questionType: 'date', contextKey: CONTEXT_KEY.CHECK_OUT, question: texts.reservation_ask_checkout,
        validation: { minDate: 'today', afterContextKey: CONTEXT_KEY.CHECK_IN }, next: 'fix_checkout_confirm',
      }),
      ...dateConfirmationNodes({ id: 'fix_checkout', role: 'checkOut', contextKey: CONTEXT_KEY.CHECK_OUT, next: 'coupon_check' }),
      fix_event_date: questionNode({
        id: 'fix_event_date', questionType: 'date', contextKey: CONTEXT_KEY.CHECK_IN, question: texts.reservation_ask_event_date,
        validation: { minDate: 'today' }, next: 'fix_event_date_confirm',
      }),
      ...dateConfirmationNodes({ id: 'fix_event_date', role: 'event', contextKey: CONTEXT_KEY.CHECK_IN, next: 'coupon_check' }),
      ...partyQuestionNodes({ id: 'fix_guests', texts, keys: PARTY_CONTEXT.RESERVATION, category: 'reservation', hasCribQuestion: true, next: 'fix_price_start' }),
      fix_name: questionNode({
        id: 'fix_name', questionType: 'text', contextKey: CONTEXT_KEY.GUEST_NAME, question: texts.reservation_ask_name,
        validation: { minLength: 2, maxLength: 120 }, next: 'build_summary',
      }),
      ...emailQuestionNodes({ id: 'fix_email', texts, next: 'build_summary', isFix: true }),
      fix_package: dynamicChoiceNode({
        id: 'fix_package', provider: CHOICE_PROVIDER.RESERVATION_PACKAGES, contextKey: CONTEXT_KEY.PACKAGE_ID, question: texts.reservation_ask_package,
        listButtonLabel: 'Ver pacotes', fallback: texts.fallback, next: 'fix_set_package',
      }),
      fix_set_package: actionNode({ id: 'fix_set_package', kind: FLOW_ACTION.SET_RESERVATION_PACKAGE, next: 'fix_price_check' }),
      ...priceProfileNodes({ prefix: 'fix_', texts, peopleNode: 'fix_guests', next: 'coupon_check' }),
      restart: setContextNode({ id: 'restart', values: { [CONTEXT_KEY.RESERVATION_PRESET]: false }, next: 'start' }),
      // The way to pay, asked only when the stay becomes a charged pre-reservation and more than one way fits (boleto only with enough notice).
      pay_method_check: actionNode({ id: 'pay_method_check', kind: FLOW_ACTION.CHECK_PAYMENT_METHODS, next: 'pay_method_check_ok' }),
      pay_method_check_ok: checkNode({ id: 'pay_method_check_ok', whenPassed: 'pay_method_boleto_gate', whenFailed: 'create' }),
      pay_method_boleto_gate: conditionNode({ id: 'pay_method_boleto_gate', contextKey: CONTEXT_KEY.HAS_BOLETO_OPTION, value: 'true', whenTrue: 'pay_method_card_gate', whenFalse: 'pay_method_two' }),
      // Card has its own minimum notice: with boleto but no card (card asked for more days than boleto) only Pix and boleto fit.
      pay_method_card_gate: conditionNode({ id: 'pay_method_card_gate', contextKey: CONTEXT_KEY.HAS_CARD_OPTION, value: 'true', whenTrue: 'pay_method_three', whenFalse: 'pay_method_pix_boleto' }),
      pay_method_pix_boleto: choiceNode({
        id: 'pay_method_pix_boleto', question: texts.reservation_ask_payment_method, options: [PAY_OPTION.PIX, PAY_OPTION.BOLETO, NAV_OPTION.HUMAN], contextKey: CONTEXT_KEY.PAYMENT_METHOD_CHOICE,
        byAnswer: { pix: 'create', boleto: 'create', human: NODE.HANDOFF }, fallback: texts.fallback,
      }),
      pay_method_three: choiceNode({
        id: 'pay_method_three', question: texts.reservation_ask_payment_method, options: [PAY_OPTION.PIX, PAY_OPTION.CARD, PAY_OPTION.BOLETO, NAV_OPTION.HUMAN], contextKey: CONTEXT_KEY.PAYMENT_METHOD_CHOICE,
        byAnswer: { pix: 'create', card: 'create', boleto: 'create', human: NODE.HANDOFF }, fallback: texts.fallback,
      }),
      pay_method_two: choiceNode({
        id: 'pay_method_two', question: texts.reservation_ask_payment_method, options: [PAY_OPTION.PIX, PAY_OPTION.CARD, NAV_OPTION.HUMAN], contextKey: CONTEXT_KEY.PAYMENT_METHOD_CHOICE,
        byAnswer: { pix: 'create', card: 'create', human: NODE.HANDOFF }, fallback: texts.fallback,
      }),
      create: { ...actionNode({ id: 'create', kind: FLOW_ACTION.CREATE_RESERVATION_REQUEST, params: { whenIncomplete: 'restart', whenBlocked: 'create_blocked' }, next: 'confirmed' }), possibleNext: ['restart', 'create_blocked'] },
      // Cancelled as many paid reservations as the company allows this year: the booking waits for the team.
      create_blocked: messageNode({ id: 'create_blocked', text: texts.reservation_cancel_blocked, next: ANYTHING_ELSE }),
      confirmed: messageNode({ id: 'confirmed', text: texts.reservation_confirmed, next: 'confirmed_code' }),
      // The code goes alone, in monospace, so it is easy to copy.
      confirmed_code: messageNode({ id: 'confirmed_code', text: `\`\`\`{{${CONTEXT_KEY.RESERVATION_CODE}}}\`\`\``, next: 'pay_pix_gate' }),
      // A paid pre-reservation: how to pay right here (Pix code alone, to copy; or the card link), then the deposit term when the stay is inside the cancellation deadline.
      pay_pix_gate: conditionNode({ id: 'pay_pix_gate', contextKey: CONTEXT_KEY.HAS_PAYMENT_PIX, value: 'true', whenTrue: 'pay_pix', whenFalse: 'pay_card_gate' }),
      pay_pix: messageNode({ id: 'pay_pix', text: texts.reservation_pay_pix, next: 'pay_pix_code' }),
      pay_pix_code: messageNode({ id: 'pay_pix_code', text: `{{${CONTEXT_KEY.PAYMENT_PIX_CODE}}}`, next: 'pay_card_gate' }),
      pay_card_gate: conditionNode({ id: 'pay_card_gate', contextKey: CONTEXT_KEY.HAS_PAYMENT_CARD, value: 'true', whenTrue: 'pay_card', whenFalse: 'pay_boleto_gate' }),
      // Boleto needs the payer's CPF and address, which never go through the chat: the button opens the guest area, where the form issues it.
      pay_boleto_gate: conditionNode({ id: 'pay_boleto_gate', contextKey: CONTEXT_KEY.HAS_PAYMENT_BOLETO, value: 'true', whenTrue: 'pay_boleto', whenFalse: 'deposit_gate' }),
      pay_boleto: ctaUrlNode({ id: 'pay_boleto', body: texts.reservation_pay_boleto, displayText: LINK_BUTTON.PAY_BOLETO, url: `{{${CONTEXT_KEY.PAYMENT_PAGE_URL}}}`, next: 'deposit_gate' }),
      pay_card: ctaUrlNode({ id: 'pay_card', body: texts.reservation_pay_card, displayText: LINK_BUTTON.PAY_CARD, url: `{{${CONTEXT_KEY.PAYMENT_CARD_URL}}}`, next: 'deposit_gate' }),
      deposit_gate: conditionNode({ id: 'deposit_gate', contextKey: CONTEXT_KEY.HAS_SECURITY_DEPOSIT, value: 'true', whenTrue: 'deposit_term', whenFalse: 'confirmed_link_gate' }),
      // The same one-time link as "Acompanhar reserva": the guest signs in and accepts the term there (with the account, IP and browser as proof).
      deposit_term: ctaUrlNode({ id: 'deposit_term', body: `{{${CONTEXT_KEY.SECURITY_DEPOSIT_TEXT}}}`, displayText: LINK_BUTTON.ACCEPT_TERM, url: `{{${CONTEXT_KEY.RESERVATION_CLAIM_URL}}}`, next: 'pay_pending_gate' }),
      // Someone with an account has the reservation linked already: the button opens the guest area instead of inviting to sign up.
      confirmed_link_gate: conditionNode({ id: 'confirmed_link_gate', contextKey: CONTEXT_KEY.ACCOUNT_LINKED, value: 'true', whenTrue: 'confirmed_link_account', whenFalse: 'confirmed_link' }),
      confirmed_link_account: ctaUrlNode({
        id: 'confirmed_link_account', body: texts.reservation_track_account, displayText: LINK_BUTTON.MY_ACCOUNT, url: `{{${CONTEXT_KEY.RESERVATION_CLAIM_URL}}}`, next: 'pay_pending_gate',
      }),
      confirmed_link: ctaUrlNode({
        id: 'confirmed_link', body: texts.reservation_track, displayText: LINK_BUTTON.RESERVATION, url: `{{${CONTEXT_KEY.RESERVATION_CLAIM_URL}}}`, next: 'pay_pending_gate',
      }),
      // A reservation still waiting for payment ends with a reminder, so a "Não, obrigado" afterwards is never taken for the end of the booking.
      pay_pending_gate: conditionNode({ id: 'pay_pending_gate', contextKey: CONTEXT_KEY.HAS_PAYMENT_PENDING, value: 'true', whenTrue: 'pay_pending_note', whenFalse: 'meals_check' }),
      pay_pending_note: messageNode({ id: 'pay_pending_note', text: texts.reservation_pay_pending, next: 'meals_check' }),
      // After a lodging request: tells the guest the restaurant serves hosted guests on demand (only when the company has a menu).
      meals_check: actionNode({ id: 'meals_check', kind: FLOW_ACTION.CHECK_MEALS_OFFER, next: 'meals_check_ok' }),
      meals_check_ok: checkNode({ id: 'meals_check_ok', whenPassed: 'meals_offer', whenFailed: 'table_check' }),
      meals_offer: messageNode({ id: 'meals_offer', text: texts.meals_offer, next: 'table_check' }),
      // Once per conversation, after a lodging request: offers a table on the stay days the restaurant opens.
      table_check: actionNode({ id: 'table_check', kind: FLOW_ACTION.CHECK_TABLE_OFFER, next: 'table_check_ok' }),
      table_check_ok: checkNode({ id: 'table_check_ok', whenPassed: 'table_offer', whenFailed: ANYTHING_ELSE }),
      table_offer: choiceNode({
        id: 'table_offer', question: texts.table_offer, options: [['table', '🍽️ Reservar mesa'], ['no', 'Agora não']],
        byAnswer: { table: flowTarget(FLOW_KEY.TABLE), no: ANYTHING_ELSE }, fallback: texts.fallback,
      }),
      cancelled: messageNode({ id: 'cancelled', text: texts.flow_cancelled, next: ANYTHING_ELSE }),
      [NODE.HANDOFF]: handoffNode(texts),
    },
  };
}
