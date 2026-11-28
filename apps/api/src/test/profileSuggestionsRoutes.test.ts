// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, reservations, suggestionRules, tenants } from '@/infra/database/schema';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, signUpGuest, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const BIRTH_DATE = '1990-03-14';
const FORBIDDEN_ON_GUEST = ['Perfil de teste', 'Peixes', 'anos', BIRTH_DATE, 'Ligue para'];

type Suggestion = { ruleId: string; actionKind: string; ruleName?: string; reasons?: string[]; note?: string; addon?: { id: string; name: string; isChosen: boolean; isApplicable: boolean }; coupon?: unknown };
type Rule = { id: string; name: string; priority: number; showToGuest: boolean; isActionAvailable: boolean; actionLabel: string | null };

let context: TestContext;
let ownerToken: string;
let tenantId = '';
let addonId = '';
let addonRuleId = '';
let noteRuleId = '';
let counter = 0;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG));
  tenantId = tenant?.id ?? '';
  await database.delete(suggestionRules).where(eq(suggestionRules.tenantId, tenantId));
  const created = await context.request({ method: 'POST', path: '/v1/addons', token: ownerToken, body: {
    groupName: 'Comemorações', name: 'Vinho de sugestão', description: '', priceCents: 9000, priceNote: '', position: 0, isPaused: false,
    rules: { occasionKinds: [], categories: ['lodging', 'event'], packageIds: [], minimumNoticeDays: null, items: [] },
  } });
  addonId = dataOf<{ id: string }>(created.body).id;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await database.delete(suggestionRules).where(eq(suggestionRules.tenantId, tenantId));
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

function ruleBody(extra: Record<string, unknown>) {
  return { name: 'Perfil de teste', conditions: {}, actionKind: 'addon', actionRef: addonId, note: '', showToGuest: false, isActive: true, ...extra };
}

async function bookEvent(params: { readonly cookie: string; readonly offersConsent: boolean; readonly seed: number }): Promise<string> {
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, headers: { cookie: params.cookie }, ip: `suggest-${params.seed}`,
    body: {
      kind: 'event', guestName: 'Ana', guestPhone: `0099988${String(1000 + params.seed)}`, guestEmail: null, checkIn: '2031-03-12', checkOut: '2031-03-15', guests: 2, adults: 2, children: 0, childrenAges: [],
      notes: '', acceptsPrivacy: true, bookerBirthDate: BIRTH_DATE, offersConsent: params.offersConsent,
    },
  });
  expect(response.status).toBe(201);
  return dataOf<{ code: string }>(response.body).code;
}

describe('rules (panel)', () => {
  test('create, validate, reorder and audit without leaking the rule content', async () => {
    const created = await context.request({ method: 'POST', path: '/v1/suggestion-rules', token: ownerToken, body: ruleBody({
      name: 'Perfil de teste', conditions: { age: { subject: 'booker', min: 35, max: 45 }, birthdayDuringStay: true }, showToGuest: true,
    }) });
    expect(created.status).toBe(201);
    addonRuleId = dataOf<Rule[]>(created.body)[0]?.id ?? '';
    const withNote = await context.request({ method: 'POST', path: '/v1/suggestion-rules', token: ownerToken, body: ruleBody({
      name: 'Anotação de signo', conditions: { signs: ['pisces'] }, actionKind: 'note', actionRef: null, note: 'Ligue para o hóspede',
    }) });
    expect(withNote.status).toBe(201);
    const rules = dataOf<Rule[]>(withNote.body);
    noteRuleId = rules.find((rule) => rule.name === 'Anotação de signo')?.id ?? '';
    expect(rules.map((rule) => rule.priority)).toEqual([0, 1]);
    expect(rules[0]).toMatchObject({ actionLabel: 'Vinho de sugestão', isActionAvailable: true });

    expect((await context.request({ method: 'POST', path: '/v1/suggestion-rules', token: ownerToken, body: ruleBody({ actionRef: null }) })).status).toBe(400);
    expect((await context.request({ method: 'POST', path: '/v1/suggestion-rules', token: ownerToken, body: ruleBody({ actionRef: '00000000-0000-4000-8000-000000000000' }) })).status).toBe(400);
    expect((await context.request({ method: 'POST', path: '/v1/suggestion-rules', token: ownerToken, body: ruleBody({ actionKind: 'coupon', actionRef: '00000000-0000-4000-8000-000000000000' }) })).status).toBe(400);
    expect((await context.request({ method: 'POST', path: '/v1/suggestion-rules', token: ownerToken, body: ruleBody({ actionKind: 'note', actionRef: null, note: '' }) })).status).toBe(400);
    expect((await context.request({ method: 'POST', path: '/v1/suggestion-rules', token: ownerToken, body: ruleBody({ actionKind: 'note', actionRef: null, note: 'x', showToGuest: true }) })).status).toBe(400);
    expect((await context.request({ method: 'POST', path: '/v1/suggestion-rules', token: ownerToken, body: ruleBody({ conditions: { age: { subject: 'booker', min: 50, max: 40 } } }) })).status).toBe(400);

    const reordered = await context.request({ method: 'PUT', path: '/v1/suggestion-rules/order', token: ownerToken, body: { ids: [noteRuleId, addonRuleId] } });
    expect(dataOf<Rule[]>(reordered.body).map((rule) => rule.id)).toEqual([noteRuleId, addonRuleId]);

    const audit = await database.select().from(auditEvents).where(eq(auditEvents.action, 'suggestion_rule.changed'));
    expect(audit.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(audit.map((event) => event.metadata))).not.toContain('Ligue');
  });

  test('another company or a malformed id answers 404', async () => {
    expect((await context.request({ method: 'DELETE', path: '/v1/suggestion-rules/nao-existe', token: ownerToken })).status).toBe(404);
    expect((await context.request({ method: 'DELETE', path: '/v1/suggestion-rules/00000000-0000-4000-8000-000000000000', token: ownerToken })).status).toBe(404);
    expect((await context.request({ method: 'GET', path: '/v1/suggestion-rules' })).status).toBe(401);
  });
});

describe('staff block and guest side', () => {
  test('the staff see every matching rule with the reason; the quick action is the existing add-on PATCH', async () => {
    const cookie = await signUpGuest({ context, slug: SLUG, phone: '00999880001', cpf: buildValidCpf(7101), ip: 'suggest-signup-1' });
    const code = await bookEvent({ cookie, offersConsent: true, seed: 1 });
    const [row] = await database.select({ id: reservations.id, consentAt: reservations.offersConsentAt }).from(reservations).where(eq(reservations.code, code));
    expect(row?.consentAt).not.toBeNull();
    const staff = dataOf<Suggestion[]>((await context.request({ method: 'GET', path: `/v1/reservations/${row?.id ?? ''}/suggestions`, token: ownerToken })).body);
    expect(staff.map((item) => item.ruleName)).toEqual(['Anotação de signo', 'Perfil de teste']);
    expect(staff[0]?.reasons).toEqual(['signo de Peixes']);
    expect(staff[1]?.reasons).toEqual(['40 anos', 'aniversário na estadia']);
    expect(staff[1]?.addon).toMatchObject({ isChosen: false, isApplicable: true });

    const patched = await context.request({ method: 'PATCH', path: `/v1/reservations/${row?.id ?? ''}`, token: ownerToken, body: { addonIds: [addonId] } });
    expect(patched.status).toBe(200);
    const after = dataOf<Suggestion[]>((await context.request({ method: 'GET', path: `/v1/reservations/${row?.id ?? ''}/suggestions`, token: ownerToken })).body);
    expect(after[1]?.addon?.isChosen).toBe(true);
  });

  test('the guest sees only allowed rules, only with the opt-in, and never a reason, name, sign or age', async () => {
    const cookie = await signUpGuest({ context, slug: SLUG, phone: '00999880002', cpf: buildValidCpf(7102), ip: 'suggest-signup-2' });
    const optedIn = await bookEvent({ cookie, offersConsent: true, seed: 2 });
    const response = await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations/${optedIn}/suggestions`, headers: { cookie } });
    const guestView = dataOf<Suggestion[]>(response.body);
    expect(guestView).toHaveLength(1);
    expect(guestView[0]?.addon?.name).toBe('Vinho de sugestão');
    for (const text of FORBIDDEN_ON_GUEST) expect(JSON.stringify(response.body)).not.toContain(text);

    const noConsentCookie = await signUpGuest({ context, slug: SLUG, phone: '00999880003', cpf: buildValidCpf(7103), ip: 'suggest-signup-3' });
    const notOptedIn = await bookEvent({ cookie: noConsentCookie, offersConsent: false, seed: 3 });
    const none = await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations/${notOptedIn}/suggestions`, headers: { cookie: noConsentCookie } });
    expect(dataOf<Suggestion[]>(none.body)).toEqual([]);
    expect((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations/${optedIn}/suggestions`, headers: { cookie: noConsentCookie } })).status).toBe(404);
    expect((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations/${optedIn}/suggestions` })).status).toBe(401);
  });

  test('revoking in the profile empties the suggestions; opting in again brings them back; both are audited without values', async () => {
    const cookie = await signUpGuest({ context, slug: SLUG, phone: '00999880004', cpf: buildValidCpf(7104), ip: 'suggest-signup-4' });
    const code = await bookEvent({ cookie, offersConsent: true, seed: 4 });
    const url = `/v1/public/${SLUG}/guests/me/reservations/${code}/suggestions`;
    expect(dataOf<{ offersConsent: boolean }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me`, headers: { cookie } })).body).offersConsent).toBe(true);
    const revoked = await context.request({ method: 'PUT', path: `/v1/public/${SLUG}/guests/me/offers-consent`, headers: { cookie }, ip: 'revoke-1', body: { isAccepted: false } });
    expect(dataOf<{ offersConsent: boolean }>(revoked.body).offersConsent).toBe(false);
    expect(dataOf<Suggestion[]>((await context.request({ method: 'GET', path: url, headers: { cookie } })).body)).toEqual([]);
    const [row] = await database.select({ consentAt: reservations.offersConsentAt }).from(reservations).where(eq(reservations.code, code));
    expect(row?.consentAt).toBeNull();
    await context.request({ method: 'PUT', path: `/v1/public/${SLUG}/guests/me/offers-consent`, headers: { cookie }, ip: 'revoke-2', body: { isAccepted: true } });
    expect(dataOf<Suggestion[]>((await context.request({ method: 'GET', path: url, headers: { cookie } })).body)).toHaveLength(1);
    const audit = await database.select().from(auditEvents).where(eq(auditEvents.action, 'guest_account.offers_consent_changed'));
    expect(audit.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(audit.map((event) => event.metadata))).not.toContain(BIRTH_DATE);
  });

  test('the booking-form preview needs the opt-in flag, matches the draft and stores nothing', async () => {
    const path = `/v1/public/${SLUG}/suggestions/preview`;
    const draft = { acceptsOffers: true, kind: 'event', checkIn: '2031-03-12', checkOut: '2031-03-15', adults: 2, booker: { birthDate: BIRTH_DATE } };
    counter += 1;
    expect((await context.request({ method: 'POST', path, ip: `preview-${counter}`, body: { ...draft, acceptsOffers: false } })).status).toBe(400);
    const response = await context.request({ method: 'POST', path, ip: `preview-${counter}`, body: draft });
    const items = dataOf<Suggestion[]>(response.body);
    expect(items).toHaveLength(1);
    expect(items[0]?.addon?.name).toBe('Vinho de sugestão');
    for (const text of FORBIDDEN_ON_GUEST) expect(JSON.stringify(response.body)).not.toContain(text);
    const off = await context.request({ method: 'POST', path, ip: `preview-${counter}`, body: { ...draft, booker: { birthDate: '2001-01-01' } } });
    expect(dataOf<Suggestion[]>(off.body)).toEqual([]);
  });

  test('a deactivated rule disappears from both sides', async () => {
    const rules = dataOf<Rule[]>((await context.request({ method: 'GET', path: '/v1/suggestion-rules', token: ownerToken })).body);
    const rule = rules.find((item) => item.id === addonRuleId);
    expect(rule).toBeDefined();
    const response = await context.request({ method: 'PUT', path: `/v1/suggestion-rules/${addonRuleId}`, token: ownerToken, body: ruleBody({
      name: 'Perfil de teste', conditions: { age: { subject: 'booker', min: 35, max: 45 }, birthdayDuringStay: true }, showToGuest: true, isActive: false,
    }) });
    expect(response.status).toBe(200);
    counter += 1;
    const preview = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/suggestions/preview`, ip: `preview-${counter}`, body: { acceptsOffers: true, kind: 'event', checkIn: '2031-03-12', checkOut: '2031-03-15', adults: 2, booker: { birthDate: BIRTH_DATE } } });
    expect(dataOf<Suggestion[]>(preview.body)).toEqual([]);
  });
});
