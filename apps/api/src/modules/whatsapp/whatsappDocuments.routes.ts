// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { documents } from '@adatechnology/meta-whatsapp-module';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';

import type { Database } from '@/infra/database/connection';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import { MEDIA_FILE_PATH, readMediaToken } from './mediaUrlSigner';
import { SimulatorDisabledError } from './whatsapp.errors';
import { listCompanyDocuments } from './whatsappDocuments.service';
import type { WhatsAppModule } from './whatsappModule';

const MAXIMUM_PREVIEW_UPLOAD_BYTES = 8 * 1024 * 1024;
const ALLOWED_PREVIEW_MIME = /^(image\/(jpeg|png|webp|gif)|application\/pdf|audio\/(ogg|mpeg|mp4|webm|aac|amr))(;.*)?$/;
const FILENAME_UNSAFE = /[^\w.\- ()À-ÿ]/g;
const ARCHIVE_CACHE = 'private, no-store';

const listQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  source: z.string().max(80).optional(),
  fileCategory: z.string().max(80).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  conversationId: z.string().uuid().optional(),
  sortDirection: z.enum(['asc', 'desc']).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});
const urlQuerySchema = z.object({ uploadId: z.string().min(1).max(256), disposition: z.enum(['inline', 'attachment']).default('inline') });
const previewUploadSchema = z.object({ base64: z.string().min(1), mimeType: z.string().min(3).max(128), filename: z.string().min(1).max(200) });
const csv = (value: string | undefined): string[] | undefined => (value ? value.split(',').map((item) => item.trim()).filter(Boolean) : undefined);

export type WhatsAppDocumentsDependencies = { readonly database: Database; readonly whatsapp: WhatsAppModule };

export function buildWhatsAppDocumentsRoutes(dependencies: WhatsAppDocumentsDependencies): RouteDefinition[] {
  const { database, whatsapp } = dependencies;
  const storage = whatsapp.mediaStorage;

  async function findOwnDocument(params: { readonly tenantId: string; readonly uploadId: string }) {
    const [row] = await database.select().from(documents).where(and(eq(documents.companyId, params.tenantId), eq(documents.uploadId, params.uploadId)));
    if (!row) throw new NotFoundError('Documento');
    return row;
  }

  return [
    defineRoute({
      method: 'GET', path: '/v1/whatsapp/documents', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CONVERSATIONS_MANAGE, tag: 'WhatsApp', summary: 'Arquivos das conversas (todas, com filtros)',
      querySchema: listQuerySchema,
      handler: async (context) => {
        const query = context.query;
        const result = await listCompanyDocuments({
          database, tenantId: actorOf(context).tenantId, search: query.search, sources: csv(query.source), categories: csv(query.fileCategory),
          from: query.from, to: query.to, conversationId: query.conversationId, sortDirection: query.sortDirection, page: query.page, limit: query.limit,
        });
        return { data: result.documents, pagination: { total: result.total, page: query.page ?? 1, perPage: query.limit ?? 20 } };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/whatsapp/documents/url', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CONVERSATIONS_MANAGE, tag: 'WhatsApp', summary: 'Link temporário (5 min) para ver ou baixar um arquivo',
      querySchema: urlQuerySchema,
      handler: async (context) => {
        const row = await findOwnDocument({ tenantId: actorOf(context).tenantId, uploadId: context.query.uploadId });
        const url = await storage.getDownloadUrl(row.uploadId, { disposition: context.query.disposition, filename: row.filename });
        return { data: { url } };
      },
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/whatsapp/documents/:uploadId', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.BOT_MANAGE, tag: 'WhatsApp', summary: 'Apaga um arquivo (dono e gerente)',
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const row = await findOwnDocument({ tenantId, uploadId: decodeURIComponent(context.params['uploadId'] ?? '') });
        await storage.delete(row.uploadId);
        await whatsapp.module.conversations.documentRepository.deleteById(tenantId, row.id);
        return { status: 204 };
      },
    }),
    defineRoute({
      // The signed token IS the authorization (5 minutes, one object); the link opens in an <img>/<a> that cannot send the panel's bearer.
      method: 'GET', path: `${MEDIA_FILE_PATH}/:token`, auth: ROUTE_AUTH.PUBLIC, tag: 'WhatsApp', summary: 'Arquivo de conversa por link assinado',
      handler: async (context) => {
        const claims = readMediaToken({ secret: whatsapp.appSecret, token: context.params['token'] ?? '', now: Date.now() });
        const object = claims ? await storage.find(claims.key) : undefined;
        if (!claims || !object) return { response: new Response('Not found', { status: 404 }) };
        const filename = (claims.filename ?? 'arquivo').replace(FILENAME_UNSAFE, '_');
        return {
          response: new Response(new Uint8Array(object.bytes), {
            headers: {
              'content-type': object.mimeType, 'content-disposition': `${claims.disposition}; filename="${filename}"`, 'content-length': String(object.bytes.byteLength),
              'x-content-type-options': 'nosniff', 'cache-control': ARCHIVE_CACHE, 'content-security-policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
            },
          }),
        };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/preview/media', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.SIMULATOR_USE, tag: 'Simulador', summary: 'Guarda o arquivo que o cliente de teste vai "enviar"',
      bodySchema: previewUploadSchema,
      handler: async (context) => {
        if (!whatsapp.isSimulator || !whatsapp.module.previewMedia) throw new SimulatorDisabledError();
        const { base64, mimeType, filename } = context.body;
        if (!ALLOWED_PREVIEW_MIME.test(mimeType)) throw new ValidationError('Use uma imagem, PDF ou áudio.');
        const buffer = Buffer.from(base64, 'base64');
        if (buffer.byteLength === 0 || buffer.byteLength > MAXIMUM_PREVIEW_UPLOAD_BYTES) throw new ValidationError('O arquivo de teste pode ter no máximo 8 MB.');
        const stored = await whatsapp.module.previewMedia.execute({ companyId: actorOf(context).tenantId, buffer, mimeType, filename });
        return { data: { uploadId: stored.uploadId, mediaId: stored.mediaId } };
      },
    }),
  ];
}
