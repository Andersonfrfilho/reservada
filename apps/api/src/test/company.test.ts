// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { desc, eq } from 'drizzle-orm';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, companyCertificates } from '@/infra/database/schema';
import { createCertificateVault } from '@/modules/company/certificateVault';
import { contrastRatio } from '@/modules/company/companyTheme';
import { buildPublicThemePresets, themePresetsSchema } from '@/modules/company/themePresets';
import { parseCertificate } from '@/modules/company/pkcs12Parser';
import { setLogSink } from '@/shared/logging/logger';
import { isValidCnpj, maskCnpj } from '@/shared/text/cnpj';
import { isValidPostalCode, maskPostalCode } from '@/shared/text/postalCode';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';
import { FICTIONAL_CNPJ, buildTestPfx } from './testCertificate';

setDefaultTimeout(60_000);

const PASSWORD = 'segredo-do-certificado-9X';
const SLUG = environment.DEFAULT_TENANT_SLUG;
const PROFILE = {
  tradeName: 'Pousada Exemplo', legalName: 'Pousada Exemplo Ltda', taxId: '11.222.333/0001-81', municipalRegistration: '12345', stateRegistration: '',
  email: 'contato@exemplo.local', phone: '(00) 99999-0000',
  address: { postalCode: '00000-000', street: 'Rua Exemplo', streetNumber: '10', complement: '', district: 'Centro', city: 'Cidade Exemplo', state: 'SP' },
};

let context: TestContext;
let ownerToken: string;
let managerToken: string;
let frontDeskToken: string;

async function loginAs(params: { readonly name: string; readonly email: string; readonly role: string }): Promise<string> {
  const password = 'senha-forte-123';
  await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { ...params, password } });
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: params.email, password }, ip: `login-${params.email}` });
  return dataOf<{ accessToken: string }>(login.body).accessToken;
}

async function uploadCertificate(params: { readonly token?: string; readonly bytes: Uint8Array | string; readonly password?: string }): Promise<{ status: number; text: string }> {
  const form = new FormData();
  form.append('file', new Blob([Buffer.from(params.bytes)]), 'certificado.pfx');
  if (params.password !== undefined) form.append('password', params.password);
  const response = await context.application.router.handle(new Request('http://localhost/v1/company/certificate', {
    method: 'PUT', body: form, headers: params.token ? { authorization: `Bearer ${params.token}` } : {},
  }), `ip-${Math.random()}`);
  return { status: response?.status ?? 0, text: (await response?.text()) ?? '' };
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  managerToken = await loginAs({ name: 'Gerente', email: 'gerente-empresa@teste.local', role: 'manager' });
  frontDeskToken = await loginAs({ name: 'Recepção', email: 'recepcao-empresa@teste.local', role: 'front_desk' });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => { await context.stop(); });

describe('CNPJ, CEP and contrast rules', () => {
  test('accepts a generated CNPJ with or without mask and rejects bad check digits and repeated digits', () => {
    expect(isValidCnpj(FICTIONAL_CNPJ)).toBe(true);
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCnpj('11.222.333/0001-82')).toBe(false);
    expect(isValidCnpj('00000000000000')).toBe(false);
    expect(isValidCnpj('1122233300018')).toBe(false);
  });

  test('masks while typing', () => {
    expect(maskCnpj('112223330001')).toBe('11.222.333/0001');
    expect(maskCnpj('11222333000181999')).toBe('11.222.333/0001-81');
    expect(maskPostalCode('00000000')).toBe('00000-000');
    expect(isValidPostalCode('00000-000')).toBe(true);
    expect(isValidPostalCode('0000-000')).toBe(false);
  });

  test('contrast ratio follows WCAG', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
  });
});

describe('access: only the owner', () => {
  const calls = [
    { method: 'GET', path: '/v1/company' },
    { method: 'PUT', path: '/v1/company', body: PROFILE },
    { method: 'PUT', path: '/v1/company/theme', body: { primaryColor: '#146466' } },
    { method: 'GET', path: '/v1/company/certificate' },
    { method: 'DELETE', path: '/v1/company/certificate' },
  ];

  test('manager and front desk get 403 on every company route, anonymous gets 401', async () => {
    for (const call of calls) {
      expect((await context.request({ ...call, token: managerToken })).status).toBe(403);
      expect((await context.request({ ...call, token: frontDeskToken })).status).toBe(403);
      expect((await context.request({ ...call })).status).toBe(401);
    }
    expect((await uploadCertificate({ token: managerToken, bytes: 'x', password: 'x' })).status).toBe(403);
    expect((await uploadCertificate({ token: frontDeskToken, bytes: 'x', password: 'x' })).status).toBe(403);
    expect((await uploadCertificate({ bytes: 'x', password: 'x' })).status).toBe(401);
  });
});

describe('identification, contact and address', () => {
  test('the owner saves and reads back; the trade name feeds the public site', async () => {
    const saved = await context.request({ method: 'PUT', path: '/v1/company', token: ownerToken, body: { ...PROFILE, tradeName: 'Pousada Exemplo Norte' } });
    expect(saved.status).toBe(200);
    const read = dataOf<{ profile: typeof PROFILE }>((await context.request({ method: 'GET', path: '/v1/company', token: ownerToken })).body).profile;
    expect(read.taxId).toBe(FICTIONAL_CNPJ);
    expect(read.address.postalCode).toBe('00000000');
    expect(read.phone).toBe('00999990000');
    const site = dataOf<{ name: string }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
    expect(site.name).toBe('Pousada Exemplo Norte');
    await context.request({ method: 'PUT', path: '/v1/company', token: ownerToken, body: PROFILE });
  });

  test('the server refuses a CNPJ with a wrong check digit and names the field', async () => {
    const response = await context.request({ method: 'PUT', path: '/v1/company', token: ownerToken, body: { ...PROFILE, taxId: '11.222.333/0001-82' } });
    expect(response.status).toBe(400);
    expect(JSON.stringify(response.body)).toContain('taxId');
  });

  test('the audit trail records the change without the CNPJ value', async () => {
    const [event] = await database.select().from(auditEvents).where(eq(auditEvents.action, 'company.profile_changed')).orderBy(desc(auditEvents.createdAt)).limit(1);
    expect(event?.ip).toBeTruthy();
    expect(JSON.stringify(event?.metadata)).not.toContain(FICTIONAL_CNPJ);
  });
});

describe('theme', () => {
  test('refuses a primary color too dark/light for white text and a malformed color', async () => {
    expect((await context.request({ method: 'PUT', path: '/v1/company/theme', token: ownerToken, body: { primaryColor: '#f0f0f0' } })).status).toBe(400);
    expect((await context.request({ method: 'PUT', path: '/v1/company/theme', token: ownerToken, body: { accentColor: '#101010' } })).status).toBe(400);
    expect((await context.request({ method: 'PUT', path: '/v1/company/theme', token: ownerToken, body: { primaryColor: 'azul' } })).status).toBe(400);
    expect((await context.request({ method: 'PUT', path: '/v1/company/theme', token: ownerToken, body: { fontPairId: 'comic-sans' } })).status).toBe(400);
  });

  test('stores the palette and font pair, exposes them publicly, survives the site form save, and clears back to the product look', async () => {
    const saved = await context.request({ method: 'PUT', path: '/v1/company/theme', token: ownerToken, body: { primaryColor: '#7A2E4D', accentColor: '#FBE6DC', fontPairId: 'playfair-nunito-sans' } });
    expect(saved.status).toBe(200);
    const readSite = async () => dataOf<{ theme: Record<string, unknown> & { primaryColor: string | null } }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body).theme;
    expect((await readSite())).toMatchObject({ primaryColor: '#7a2e4d', accentColor: '#fbe6dc', fonts: { headingFamily: "'Playfair Display', 'Playfair Display Fallback', Georgia, serif" } });
    const settings = dataOf<Record<string, unknown>>((await context.request({ method: 'GET', path: '/v1/settings/site', token: ownerToken })).body);
    await context.request({ method: 'PUT', path: '/v1/settings/site', token: ownerToken, body: settings });
    expect((await readSite()).primaryColor).toBe('#7a2e4d');
    await context.request({ method: 'PUT', path: '/v1/company/theme', token: ownerToken, body: { primaryColor: '', accentColor: '', fontPairId: 'space-grotesk' } });
    expect(await readSite()).toEqual({ primaryColor: null, accentColor: null, backgroundColor: null, surfaceColor: null, inkColor: null, lineColor: null, onPrimaryColor: null, dark: null, isLogoFollowingTheme: false, fonts: null });
  });

  test('stores a night palette and the logo option, refuses an incomplete or unreadable one, and removes it with null', async () => {
    const night = { primaryColor: '#e2c97e', accentColor: '#24345a', backgroundColor: '#0d1526', surfaceColor: '#16213a', inkColor: '#e8ecf6' };
    const put = (body: Record<string, unknown>) => context.request({ method: 'PUT', path: '/v1/company/theme', token: ownerToken, body });
    expect((await put({ dark: { ...night, surfaceColor: '' } })).status).toBe(400);
    expect((await put({ dark: { ...night, primaryColor: '#1a2a4a' } })).status).toBe(400);
    expect((await put({ dark: night, isLogoFollowingTheme: true })).status).toBe(200);
    const readSite = async () => dataOf<{ theme: Record<string, unknown> }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body).theme;
    expect(await readSite()).toMatchObject({ dark: night, isLogoFollowingTheme: true });
    const company = dataOf<{ theme: Record<string, unknown> }>((await context.request({ method: 'GET', path: '/v1/company', token: ownerToken })).body);
    expect(company.theme).toMatchObject({ dark: night, isLogoFollowingTheme: true });
    expect((await put({ dark: null })).status).toBe(200);
    expect(await readSite()).toMatchObject({ dark: null, isLogoFollowingTheme: false });
  });
});

describe('theme presets', () => {
  const NIGHT = { id: 'noite', label: 'Noite', tokens: { primaryColor: '#d4a853', accentColor: '#4a4336', backgroundColor: '#2d2d2d', surfaceColor: '#353535', inkColor: '#faf7f2', onPrimaryColor: '#2d2d2d' } };
  const BLUSH = { id: 'rosa', label: 'Rosa', tokens: { primaryColor: '#0f6f79', accentColor: '#f7c8b4', backgroundColor: '#fde4d9', surfaceColor: '#fff6f0', inkColor: '#23343a' } };
  const readPublic = async () => dataOf<{ theme: Record<string, unknown>; themePresets: { id: string }[] }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);

  test('schema accepts readable palettes and refuses malformed colors, low contrast and repeated ids', () => {
    expect(themePresetsSchema.safeParse([NIGHT, BLUSH]).success).toBe(true);
    expect(themePresetsSchema.safeParse([{ ...BLUSH, tokens: { ...BLUSH.tokens, primaryColor: 'azul' } }]).success).toBe(false);
    expect(themePresetsSchema.safeParse([{ ...BLUSH, tokens: { ...BLUSH.tokens, inkColor: '#fde0d5' } }]).success).toBe(false);
    expect(themePresetsSchema.safeParse([{ ...BLUSH, tokens: { ...BLUSH.tokens, primaryColor: '#f0c0a0' } }]).success).toBe(false);
    expect(themePresetsSchema.safeParse([BLUSH, { ...NIGHT, id: 'rosa' }]).success).toBe(false);
    expect(themePresetsSchema.safeParse([{ ...BLUSH, id: 'Rosa Choque' }]).success).toBe(false);
  });

  test('production never receives presets', () => {
    expect(buildPublicThemePresets({ presets: [BLUSH], isProduction: true })).toEqual([]);
    expect(buildPublicThemePresets({ presets: [BLUSH], isProduction: false })).toEqual([BLUSH]);
    expect(buildPublicThemePresets({ presets: [BLUSH], isProduction: false, isEnabled: false })).toEqual([]);
  });

  test('the "Testar cores" switch is per company: off sends no presets and survives a site-settings save, on sends them again', async () => {
    expect((await context.request({ method: 'PUT', path: '/v1/company/theme-presets', token: ownerToken, body: [NIGHT] })).status).toBe(200);
    expect((await context.request({ method: 'PUT', path: '/v1/company/theme-tester', token: managerToken, body: { isEnabled: false } })).status).toBe(403);
    expect((await context.request({ method: 'PUT', path: '/v1/company/theme-tester', token: ownerToken, body: { isEnabled: false } })).status).toBe(200);
    expect((await readPublic()).themePresets).toEqual([]);
    expect(dataOf<{ isThemeTesterEnabled: boolean }>((await context.request({ method: 'GET', path: '/v1/company', token: ownerToken })).body).isThemeTesterEnabled).toBe(false);

    const { isThemeTesterEnabled: _kept, ...settings } = dataOf<Record<string, unknown>>((await context.request({ method: 'GET', path: '/v1/settings/site', token: ownerToken })).body);
    await context.request({ method: 'PUT', path: '/v1/settings/site', token: ownerToken, body: settings });
    expect((await readPublic()).themePresets).toEqual([]);

    expect((await context.request({ method: 'PUT', path: '/v1/company/theme-tester', token: ownerToken, body: { isEnabled: true } })).status).toBe(200);
    expect((await readPublic()).themePresets.map((preset) => preset.id)).toEqual(['noite']);
    await context.request({ method: 'PUT', path: '/v1/company/theme-presets', token: ownerToken, body: [] });
  });

  test('is owner-only, stores the list, exposes it publicly, applies one as the real theme and removes it', async () => {
    const asManager = await context.request({ method: 'PUT', path: '/v1/company/theme-presets', token: managerToken, body: [BLUSH] });
    expect(asManager.status).toBe(403);
    const refused = await context.request({ method: 'PUT', path: '/v1/company/theme-presets', token: ownerToken, body: [{ ...BLUSH, tokens: { ...BLUSH.tokens, inkColor: '#fde0d5' } }] });
    expect(refused.status).toBe(400);
    expect((await context.request({ method: 'PUT', path: '/v1/company/theme-presets', token: ownerToken, body: [NIGHT, BLUSH] })).status).toBe(200);
    expect((await readPublic()).themePresets.map((preset) => preset.id)).toEqual(['noite', 'rosa']);
    const company = dataOf<{ themePresets: { id: string }[] }>((await context.request({ method: 'GET', path: '/v1/company', token: ownerToken })).body);
    expect(company.themePresets).toHaveLength(2);

    const settings = dataOf<Record<string, unknown>>((await context.request({ method: 'GET', path: '/v1/settings/site', token: ownerToken })).body);
    await context.request({ method: 'PUT', path: '/v1/settings/site', token: ownerToken, body: settings });
    expect((await readPublic()).themePresets).toHaveLength(2);

    expect((await context.request({ method: 'POST', path: '/v1/company/theme-presets/inexistente/apply', token: ownerToken })).status).toBe(404);
    expect((await context.request({ method: 'POST', path: '/v1/company/theme-presets/noite/apply', token: ownerToken })).status).toBe(200);
    // A dark palette becomes the night side and leaves the light colors alone.
    expect((await readPublic()).theme).toMatchObject({ primaryColor: null, dark: { primaryColor: '#d4a853', backgroundColor: '#2d2d2d', inkColor: '#faf7f2', onPrimaryColor: '#2d2d2d' } });
    expect((await context.request({ method: 'POST', path: '/v1/company/theme-presets/rosa/apply', token: ownerToken })).status).toBe(200);
    expect((await readPublic()).theme).toMatchObject({ backgroundColor: BLUSH.tokens.backgroundColor, dark: { primaryColor: '#d4a853' } });

    expect((await context.request({ method: 'DELETE', path: '/v1/company/theme-presets/noite', token: ownerToken })).status).toBe(200);
    expect((await readPublic()).themePresets.map((preset) => preset.id)).toEqual(['rosa']);
    expect((await context.request({ method: 'DELETE', path: '/v1/company/theme-presets/noite', token: ownerToken })).status).toBe(404);

    await context.request({ method: 'PUT', path: '/v1/company/theme-presets', token: ownerToken, body: [] });
    await context.request({ method: 'PUT', path: '/v1/company/theme', token: ownerToken, body: { primaryColor: '', accentColor: '', fontPairId: 'space-grotesk' } });
    expect((await readPublic()).themePresets).toEqual([]);
    expect((await readPublic()).theme).toMatchObject({ primaryColor: null, backgroundColor: null, dark: null, isLogoFollowingTheme: false });
  });
});

describe('A1 certificate', () => {
  const logLines: string[] = [];

  test('parses, seals both file and password, and never returns or logs the password', async () => {
    setLogSink((line) => logLines.push(line));
    const pfx = buildTestPfx({ password: PASSWORD, commonName: `POUSADA EXEMPLO LTDA:${FICTIONAL_CNPJ}`, validDays: 200 });
    const response = await uploadCertificate({ token: ownerToken, bytes: pfx, password: PASSWORD });
    expect(response.status).toBe(200);
    expect(response.text).not.toContain(PASSWORD);
    const summary = JSON.parse(response.text).data as Record<string, unknown>;
    expect(summary).toMatchObject({ hasCertificate: true, subjectName: `POUSADA EXEMPLO LTDA:${FICTIONAL_CNPJ}`, subjectTaxId: FICTIONAL_CNPJ, status: 'valid', matchesCompanyTaxId: true });
    const read = await context.request({ method: 'GET', path: '/v1/company/certificate', token: ownerToken });
    expect(JSON.stringify(read.body)).not.toContain(PASSWORD);
    expect(JSON.stringify(read.body)).not.toContain('sealed');

    const [row] = await database.select().from(companyCertificates);
    expect(row?.sealedPfx).not.toContain(Buffer.from(pfx).toString('base64').slice(0, 40));
    expect(row?.sealedPassword).not.toContain(PASSWORD);
    expect(row?.sealedPassword).not.toContain(Buffer.from(PASSWORD).toString('base64'));
    const vault = createCertificateVault({ keyId: environment.SECRET_ENVELOPE_KEY_ID, keyBase64: environment.SECRET_ENVELOPE_KEY ?? '' });
    const opened = await vault.open({ tenantId: row?.tenantId ?? '', sealedPfx: row?.sealedPfx ?? '', sealedPassword: row?.sealedPassword ?? '' });
    expect(opened.password).toBe(PASSWORD);
    expect(parseCertificate({ bytes: opened.pfx, password: opened.password }).fingerprint).toBe(row?.fingerprint ?? '');
    setLogSink(undefined);
    expect(logLines.join('\n')).not.toContain(PASSWORD);
    const [event] = await database.select().from(auditEvents).where(eq(auditEvents.action, 'company.certificate_uploaded')).limit(1);
    expect(event?.ip).toBeTruthy();
    expect(JSON.stringify(event)).not.toContain(PASSWORD);
  });

  test('an envelope moved to another tenant cannot be opened', async () => {
    const [row] = await database.select().from(companyCertificates);
    const vault = createCertificateVault({ keyId: environment.SECRET_ENVELOPE_KEY_ID, keyBase64: environment.SECRET_ENVELOPE_KEY ?? '' });
    await expect(vault.open({ tenantId: '00000000-0000-4000-8000-000000000000', sealedPfx: row?.sealedPfx ?? '', sealedPassword: row?.sealedPassword ?? '' })).rejects.toThrow();
  });

  test('wrong password, garbage and an expired certificate are refused without touching the stored one', async () => {
    const [before] = await database.select().from(companyCertificates);
    const pfx = buildTestPfx({ password: PASSWORD, commonName: 'OUTRA EMPRESA', validDays: 100 });
    const wrong = await uploadCertificate({ token: ownerToken, bytes: pfx, password: 'senha-errada' });
    expect(wrong.status).toBe(422);
    expect(JSON.parse(wrong.text).error.code).toBe('CERTIFICATE_PASSWORD_INVALID');
    expect(wrong.text).not.toContain('senha-errada');
    expect(JSON.parse((await uploadCertificate({ token: ownerToken, bytes: 'isto não é um pfx', password: PASSWORD })).text).error.code).toBe('CERTIFICATE_INVALID');
    const expired = buildTestPfx({ password: PASSWORD, commonName: 'VENCIDA', validDays: -1, startedDaysAgo: 30 });
    expect(JSON.parse((await uploadCertificate({ token: ownerToken, bytes: expired, password: PASSWORD })).text).error.code).toBe('CERTIFICATE_EXPIRED');
    expect((await uploadCertificate({ token: ownerToken, bytes: pfx })).status).toBe(400);
    const [after] = await database.select().from(companyCertificates);
    expect(after?.fingerprint).toBe(before?.fingerprint ?? '');
  });

  test('replacing with a certificate that expires in 10 days shows the warning state and a CNPJ mismatch', async () => {
    const pfx = buildTestPfx({ password: PASSWORD, commonName: 'OUTRA EMPRESA:99888777000155', validDays: 10 });
    const response = await uploadCertificate({ token: ownerToken, bytes: pfx, password: PASSWORD });
    const summary = JSON.parse(response.text).data as { status: string; daysRemaining: number; matchesCompanyTaxId: boolean | null };
    expect(summary.status).toBe('expiring');
    expect(summary.daysRemaining).toBeLessThanOrEqual(10);
    expect(summary.matchesCompanyTaxId).toBe(false);
    const rows = await database.select().from(companyCertificates);
    expect(rows).toHaveLength(1);
  });

  test('removing deletes the sealed data and a second removal is 404', async () => {
    expect((await context.request({ method: 'DELETE', path: '/v1/company/certificate', token: ownerToken })).status).toBe(200);
    expect(await database.select().from(companyCertificates)).toHaveLength(0);
    expect(dataOf<{ hasCertificate: boolean }>((await context.request({ method: 'GET', path: '/v1/company/certificate', token: ownerToken })).body).hasCertificate).toBe(false);
    expect((await context.request({ method: 'DELETE', path: '/v1/company/certificate', token: ownerToken })).status).toBe(404);
  });
});

describe('certificate expiry notifications', () => {
  test('announces 30, 7, 1 days and expired once each, and starts over after a replacement', async () => {
    const { CertificateExpiryCheck, reachedMilestone } = await import('@/modules/company/certificateExpiry.service');
    const day = 86_400_000;
    const base = new Date('2030-01-01T12:00:00Z');
    expect(reachedMilestone({ validTo: new Date(base.getTime() + 40 * day), now: base })).toBeUndefined();
    expect(reachedMilestone({ validTo: new Date(base.getTime() + 20 * day), now: base })?.milestone).toBe(30);
    expect(reachedMilestone({ validTo: new Date(base.getTime() + 5 * day), now: base })?.milestone).toBe(7);
    expect(reachedMilestone({ validTo: new Date(base.getTime() - day), now: base })?.milestone).toBe(0);

    const upload = buildTestPfx({ password: PASSWORD, commonName: 'EXPIRA:11222333000181', validDays: 25 });
    expect((await uploadCertificate({ token: ownerToken, bytes: upload, password: PASSWORD })).status).toBe(200);
    const sent: string[] = [];
    let now = new Date();
    const check = new CertificateExpiryCheck(database, async (notification) => { sent.push(notification.title); }, () => now);
    expect(await check.runOnce()).toBe(1);
    expect(await check.runOnce()).toBe(0);
    now = new Date(now.getTime() + 20 * day);
    expect(await check.runOnce()).toBe(1);
    now = new Date(now.getTime() + 10 * day);
    expect(await check.runOnce()).toBe(1);
    expect(await check.runOnce()).toBe(0);
    expect(sent).toHaveLength(3);
    expect(sent[2]).toContain('venceu');
    expect((await uploadCertificate({ token: ownerToken, bytes: upload, password: PASSWORD })).status).toBe(200);
    expect(await new CertificateExpiryCheck(database, async () => undefined, () => new Date()).runOnce()).toBe(1);
  });
});
