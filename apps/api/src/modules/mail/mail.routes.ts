// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, count, desc, eq } from 'drizzle-orm';
import sharp from 'sharp';
import { z } from 'zod';

import { EMAIL_MODE, resolveAppEnvironment, type Environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';
import { emailOutbox, reservations, serviceInvoices } from '@/infra/database/schema';
import { getObjectStorage } from '@/infra/storage/createObjectStorage';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import type { TenantMediaStore } from '@/modules/media/tenantMedia.store';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { NotFoundError } from '@/shared/errors/AppError';
import type { PackagesService } from '@/modules/catalog/packages.service';
import { maskEmail } from '@/modules/security/securityAudit';

import { LOGO_CONTENT_ID } from './mail.constant';
import { findMailAddress } from './mailAddress';
import { buildMailContact, safeBrandColor } from './mailLayout';
import { readableTextOn } from './emailBlocks';
import { toMailLocale } from './mailText';
import { joinSitePath } from '@/modules/site/sitePath';
import { MAIL_ASSET_KIND, buildMailAssetUrl, isValidMailAssetSignature, type MailAssetKind } from './mailAssets';
import { isMarkedEnvironment } from './mailEnvironmentMark';
import { TEMPLATE_PREVIEW_TTL_SECONDS, TemplatePreviewStore, renderTemplatePreview } from './mailTemplatePreview';
import { buildReservationCalendar } from './reservationCalendar';

const CALENDAR_CANCELLED_STATUSES: ReadonlySet<string> = new Set(['cancelled', 'refused', 'expired']);

const TAG = 'E-mails';
const assetQuerySchema = z.object({ exp: z.coerce.number().int(), sig: z.string().regex(/^[0-9a-f]{64}$/) });
const listQuerySchema = z.object({ page: z.coerce.number().int().min(1).default(1), perPage: z.coerce.number().int().min(1).max(100).default(25) });
const SVG_MIME = 'image/svg+xml';
const PREVIEW_TTL_SECONDS = 10 * 60;
const TEMPLATE_PREVIEW_CONTENT_SECURITY_POLICY = "default-src 'none'; img-src 'self' data: https:; style-src 'unsafe-inline'; sandbox";
const templatePreviewBodySchema = z.object({ key: z.string().min(1).max(120), subject: z.string().max(300).optional(), body: z.string().max(200_000), locale: z.string().max(10).optional() });
const PREVIEW_CONTENT_SECURITY_POLICY = "default-src 'none'; img-src data: https:; style-src 'unsafe-inline'; sandbox";

export type MailRoutesDependencies = {
  readonly database: Database;
  readonly environment: Environment;
  readonly tenantsService: TenantsService;
  readonly mediaStore: TenantMediaStore;
  readonly packagesService: PackagesService;
  readonly previews?: TemplatePreviewStore;
};

// Display height of the header drawing; the PNG is drawn at twice that for sharp screens, the width follows the drawing's own proportion.
export const EMAIL_LOGO_HEIGHT_PX = 88;
const PNG_MIME = 'image/png';
const RENDER_SCALE = 2;

export type EmailLogoImage = { readonly bytes: Buffer; readonly mime: string; readonly width: number; readonly height: number };

// The header shows only the drawing (the symbol), never the logo with its lettering squeezed into a square. A one-colour symbol is painted in the
// colour that reads on the company colour (white on a dark green), keeping its own transparent gaps; without a symbol, the light version or the logo goes as it is.
export type BrandMedia = { readonly media: { readonly bytes: Buffer; readonly mime: string }; readonly isMark: boolean; readonly primaryColor: string | undefined };

// Same order everywhere the company's picture is drawn: symbol, light version, logo.
export async function findBrandMedia(params: { readonly tenantsService: TenantsService; readonly mediaStore: TenantMediaStore; readonly tenantId: string }): Promise<BrandMedia | undefined> {
  const tenant = await params.tenantsService.findById(params.tenantId);
  const brand = tenant.siteSettings.brand;
  const candidates = [brand?.markId, brand?.lightId, brand?.logoId].filter((id): id is string => Boolean(id));
  for (const mediaId of candidates) {
    const media = await params.mediaStore.find({ tenantId: tenant.id, mediaId });
    if (media) return { media, isMark: mediaId === brand?.markId, primaryColor: tenant.siteSettings.theme?.primaryColor };
  }
  return undefined;
}

export async function findEmailLogo(params: { readonly tenantsService: TenantsService; readonly mediaStore: TenantMediaStore; readonly tenantId: string }): Promise<EmailLogoImage | undefined> {
  const found = await findBrandMedia(params);
  if (!found) return undefined;
  const tint = found.isMark ? readableTextOn(safeBrandColor(found.primaryColor)) : undefined;
  return renderEmailLogo({ bytes: Buffer.from(found.media.bytes), isSvg: found.media.mime === SVG_MIME, tint });
}

// PNG at a fixed height with the proportion kept (e-mail clients do not draw SVG); `tint` repaints every visible pixel in one colour, by the alpha channel.
export async function renderEmailLogo(params: { readonly bytes: Buffer; readonly isSvg: boolean; readonly tint?: string | undefined }): Promise<EmailLogoImage> {
  const resized = sharp(params.bytes, params.isSvg ? { density: 300 } : {}).resize({ height: EMAIL_LOGO_HEIGHT_PX * RENDER_SCALE }).ensureAlpha();
  const { data, info } = await resized.raw().toBuffer({ resolveWithObject: true });
  if (params.tint) {
    const red = Number.parseInt(params.tint.slice(1, 3), 16);
    const green = Number.parseInt(params.tint.slice(3, 5), 16);
    const blue = Number.parseInt(params.tint.slice(5, 7), 16);
    for (let index = 0; index < data.length; index += info.channels) {
      data[index] = red;
      data[index + 1] = green;
      data[index + 2] = blue;
    }
  }
  const bytes = await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).png().toBuffer();
  return { bytes, mime: PNG_MIME, width: Math.round(info.width / RENDER_SCALE), height: Math.round(info.height / RENDER_SCALE) };
}

export function buildMailRoutes(dependencies: MailRoutesDependencies): RouteDefinition[] {
  const { database, environment, tenantsService, mediaStore, packagesService } = dependencies;
  const previews = dependencies.previews ?? new TemplatePreviewStore();
  const mode = environment.EMAIL_MODE;

  async function signedAsset(params: { readonly kind: MailAssetKind; readonly id: string; readonly query: { readonly exp: number; readonly sig: string } }) {
    const isValid = isValidMailAssetSignature({ secret: environment.JWT_SECRET, kind: params.kind, id: params.id, expiresAt: params.query.exp, signature: params.query.sig });
    if (!isValid) throw new NotFoundError('Arquivo');
  }

  async function withInlineLogo(params: { readonly tenantId: string; readonly html: string }): Promise<string> {
    const logo = await findEmailLogo({ tenantsService, mediaStore, tenantId: params.tenantId });
    if (!logo) return params.html;
    return params.html.replaceAll(`cid:${LOGO_CONTENT_ID}`, `data:${logo.mime};base64,${logo.bytes.toString('base64')}`);
  }

  return [
    defineRoute({
      method: 'GET', path: '/v1/mail-assets/logo/:id', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Logo para o e-mail (link assinado, vida curta)', querySchema: assetQuerySchema,
      handler: async (context) => {
        const tenantId = context.params['id'] ?? '';
        await signedAsset({ kind: MAIL_ASSET_KIND.LOGO, id: tenantId, query: context.query });
        const logo = await findEmailLogo({ tenantsService, mediaStore, tenantId });
        if (!logo) throw new NotFoundError('Logo');
        return { response: new Response(logo.bytes, { headers: { 'content-type': logo.mime, 'cache-control': 'private, max-age=3600' } }) };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/mail-assets/calendar/:id', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Convite de calendário da reserva (link assinado, vida curta)', querySchema: assetQuerySchema,
      handler: async (context) => {
        const reservationId = context.params['id'] ?? '';
        await signedAsset({ kind: MAIL_ASSET_KIND.CALENDAR, id: reservationId, query: context.query });
        const [row] = await database.select().from(reservations).where(eq(reservations.id, reservationId));
        if (!row) throw new NotFoundError('Reserva');
        const tenant = await tenantsService.findById(row.tenantId);
        const calendar = buildReservationCalendar({
          code: row.code, title: `${tenant.name} · ${row.packageName ?? 'Reserva'}`, checkIn: row.checkIn, checkOut: row.checkOut, reservedTime: row.reservedTime,
          location: tenant.siteSettings.location?.routeUrl ?? '', timezone: tenant.timezone,
          updatedAt: row.updatedAt, isCancelled: CALENDAR_CANCELLED_STATUSES.has(row.status),
        });
        return { response: new Response(calendar, { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': `attachment; filename="${row.code}.ics"` } }) };
      },
    }),
    ...([
      { kind: MAIL_ASSET_KIND.INVOICE_PDF, segment: 'invoice-pdf', file: 'pdf', type: 'application/pdf', name: 'nfse.pdf' },
      { kind: MAIL_ASSET_KIND.INVOICE_XML, segment: 'invoice-xml', file: 'xml', type: 'application/xml', name: 'nfse.xml' },
    ] as const).map((asset) => defineRoute({
      method: 'GET', path: `/v1/mail-assets/${asset.segment}/:id`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Arquivo da nota fiscal para o e-mail (link assinado, vida curta)', querySchema: assetQuerySchema,
      handler: async (context) => {
        const invoiceId = context.params['id'] ?? '';
        await signedAsset({ kind: asset.kind, id: invoiceId, query: context.query });
        const [invoice] = await database.select({ xml: serviceInvoices.xmlObjectKey, pdf: serviceInvoices.pdfObjectKey }).from(serviceInvoices).where(eq(serviceInvoices.id, invoiceId));
        const key = asset.file === 'pdf' ? invoice?.pdf : invoice?.xml;
        const bytes = key ? await getObjectStorage().get(key) : undefined;
        if (!bytes) throw new NotFoundError('Arquivo');
        return { response: new Response(bytes, { headers: { 'content-type': asset.type, 'content-disposition': `attachment; filename="${asset.name}"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } }) };
      },
    })),
    defineRoute({
      method: 'GET', path: '/v1/mail-assets/preview/:id', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Prévia de um e-mail capturado (link assinado de poucos minutos, para o quadro da tela)', querySchema: assetQuerySchema,
      handler: async (context) => {
        const outboxId = context.params['id'] ?? '';
        await signedAsset({ kind: MAIL_ASSET_KIND.PREVIEW, id: outboxId, query: context.query });
        const [row] = await database.select().from(emailOutbox).where(eq(emailOutbox.id, outboxId));
        if (!row) throw new NotFoundError('E-mail');
        const html = await withInlineLogo({ tenantId: row.tenantId, html: row.html });
        // Its own policy: the e-mail is styled inline and may carry anything, so it runs with no script, no network and no access to the panel.
        return { response: new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': PREVIEW_CONTENT_SECURITY_POLICY, 'x-content-type-options': 'nosniff', 'x-frame-options': 'SAMEORIGIN', 'cache-control': 'no-store' } }) };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/mail-assets/template-preview/:id', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Prévia renderizada de um modelo de e-mail (link assinado, poucos minutos)', querySchema: assetQuerySchema,
      handler: async (context) => {
        const previewId = context.params['id'] ?? '';
        await signedAsset({ kind: MAIL_ASSET_KIND.TEMPLATE_PREVIEW, id: previewId, query: context.query });
        const html = previews.find(previewId);
        if (html === undefined) throw new NotFoundError('Prévia');
        return { response: new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': TEMPLATE_PREVIEW_CONTENT_SECURITY_POLICY, 'x-content-type-options': 'nosniff', 'x-frame-options': 'SAMEORIGIN', 'cache-control': 'no-store' } }) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/mail-templates/preview', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.BOT_MANAGE, tag: TAG, summary: 'Renderiza um modelo de e-mail como será enviado, com os dados da empresa', bodySchema: templatePreviewBodySchema,
      handler: async (context) => {
        const tenantId = context.staff?.tenantId ?? '';
        const tenant = await tenantsService.findById(tenantId);
        const [firstPackage] = await packagesService.list({ tenantId, onlyActive: true });
        const logo = await findEmailLogo({ tenantsService, mediaStore, tenantId });
        const secret = environment.JWT_SECRET;
        const mailSiteUrl = `${environment.PUBLIC_BASE_URL.replace(/\/$/, '')}${joinSitePath({ basePath: environment.SITE_BASE_PATH, path: '/' })}`;
        const logoUrl = logo ? buildMailAssetUrl({ secret, baseUrl: '', kind: MAIL_ASSET_KIND.LOGO, id: tenant.id, ttlSeconds: TEMPLATE_PREVIEW_TTL_SECONDS }) : undefined;
        const rendered = await renderTemplatePreview({
          key: context.body.key, locale: toMailLocale(context.body.locale), subject: context.body.subject ?? '', body: context.body.body, tenant: { name: tenant.name, primaryColor: tenant.siteSettings.theme?.primaryColor, contact: buildMailContact({ siteSettings: tenant.siteSettings, siteUrl: mailSiteUrl, address: await findMailAddress({ database, tenantId }) }) },
          packageName: firstPackage?.name, logoUrl, logoSize: logo ? { width: logo.width, height: logo.height } : undefined, buttonUrl: `${environment.PUBLIC_BASE_URL.replace(/\/$/, '')}/conta`, isEnvironmentMarked: isMarkedEnvironment(resolveAppEnvironment(environment)),
        });
        const previewId = previews.put(rendered.html);
        const url = buildMailAssetUrl({ secret, baseUrl: '', kind: MAIL_ASSET_KIND.TEMPLATE_PREVIEW, id: previewId, ttlSeconds: TEMPLATE_PREVIEW_TTL_SECONDS });
        return { data: { html: rendered.html, subject: rendered.subject, url } };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/email-outbox', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.BOT_MANAGE, tag: TAG, summary: 'E-mails capturados no modo de teste', querySchema: listQuerySchema,
      handler: async (context) => {
        const tenantId = context.staff?.tenantId ?? '';
        const where = eq(emailOutbox.tenantId, tenantId);
        const [totalRow] = await database.select({ total: count() }).from(emailOutbox).where(where);
        const rows = await database.select({ id: emailOutbox.id, to: emailOutbox.toAddress, subject: emailOutbox.subject, createdAt: emailOutbox.createdAt }).from(emailOutbox)
          .where(where).orderBy(desc(emailOutbox.createdAt)).limit(context.query.perPage).offset((context.query.page - 1) * context.query.perPage);
        const items = rows.map((row) => ({ id: row.id, toMasked: maskEmail(row.to), subject: row.subject, createdAt: row.createdAt.toISOString() }));
        return { data: { mode, isTestMode: mode === EMAIL_MODE.TEST, items }, pagination: { total: totalRow?.total ?? 0, page: context.query.page, perPage: context.query.perPage } };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/email-outbox/:id', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.BOT_MANAGE, tag: TAG, summary: 'Prévia de um e-mail capturado',
      handler: async (context) => {
        const tenantId = context.staff?.tenantId ?? '';
        const [row] = await database.select().from(emailOutbox).where(and(eq(emailOutbox.id, context.params['id'] ?? ''), eq(emailOutbox.tenantId, tenantId)));
        if (!row) throw new NotFoundError('E-mail');
        return { data: { id: row.id, toMasked: maskEmail(row.toAddress), subject: row.subject, previewUrl: buildMailAssetUrl({ secret: environment.JWT_SECRET, baseUrl: '', kind: MAIL_ASSET_KIND.PREVIEW, id: row.id, ttlSeconds: PREVIEW_TTL_SECONDS }), text: row.textBody, attachments: row.attachments, createdAt: row.createdAt.toISOString() } };
      },
    }),
  ];
}
