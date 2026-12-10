// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { NotFoundError } from '@/shared/errors/AppError';

import type { SiteChatService, SiteChatSession } from './siteChat.service';

const TAG = 'Chat do site';
// The contract of the SDK web-chat widget (`WIDGET_PATH`).
const SESSIONS_PATH = '/v1/widget/sessions';
const STREAM_INTERVAL_MS = 2_000;
const STREAM_LIFETIME_MS = 55_000;
const CHANGE_MESSAGE = 'data: {}\n\n';
const VISITOR_NAME = 'Visitante do site';
const startLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
const messageLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });
const readLimiter = createRateLimiter({ limit: 240, windowMs: 60_000 });
const messageSchema = z.object({ text: z.string().trim().min(1, 'Escreva uma mensagem').max(1000) });

type Dependencies = {
  readonly siteChat: SiteChatService;
  // The company of this deploy (the widget has no slug in its contract).
  readonly defaultTenantId: () => Promise<string>;
  readonly isEnabled: (tenantId: string) => Promise<boolean>;
};

function sessionOf(params: { readonly siteChat: SiteChatService; readonly sessionId: string | undefined }): SiteChatSession {
  const session = params.siteChat.read(params.sessionId ?? '');
  if (!session) throw new NotFoundError('Conversa');
  return session;
}

// Only says "something changed"; the widget then reads the transcript (the stream never carries text).
function changeStream(params: { readonly siteChat: SiteChatService; readonly session: SiteChatSession }): Response {
  let timer: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      let last = await params.siteChat.version(params.session);
      const startedAt = Date.now();
      // The widget listens to the default (unnamed) `message` event, and reads the transcript on every one: the first is sent on connect
      // so what arrived while the stream was reconnecting (it lasts under a minute) is not missed.
      controller.enqueue(encoder.encode(`: ok\n\n${CHANGE_MESSAGE}`));
      timer = setInterval(() => {
        void params.siteChat.version(params.session).then((current) => {
          if (current !== last) {
            last = current;
            controller.enqueue(encoder.encode(CHANGE_MESSAGE));
          }
          if (Date.now() - startedAt > STREAM_LIFETIME_MS) {
            clearInterval(timer);
            controller.close();
          }
        }).catch(() => { clearInterval(timer); controller.close(); });
      }, STREAM_INTERVAL_MS);
    },
    cancel() { clearInterval(timer); },
  });
  return new Response(stream, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' } });
}

export function buildSiteChatRoutes(dependencies: Dependencies): RouteDefinition[] {
  const { siteChat } = dependencies;
  return [
    defineRoute({ method: 'POST', path: SESSIONS_PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Abrir uma conversa no chat do site',
      handler: async (context) => {
        startLimiter.consume(context.ip);
        const tenantId = await dependencies.defaultTenantId();
        if (!(await dependencies.isEnabled(tenantId))) throw new NotFoundError('Chat');
        return { response: Response.json({ data: { sessionId: await siteChat.start({ tenantId, channel: 'webchat', profileName: VISITOR_NAME }) } }, { status: 201 }) };
      } }),
    defineRoute({ method: 'GET', path: `${SESSIONS_PATH}/:sessionId/messages`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Mensagens da conversa do chat do site',
      handler: async (context) => {
        readLimiter.consume(context.ip);
        return { response: Response.json({ data: await siteChat.transcript(sessionOf({ siteChat, sessionId: context.params['sessionId'] })) }, { headers: { 'cache-control': 'no-store' } }) };
      } }),
    defineRoute({ method: 'POST', path: `${SESSIONS_PATH}/:sessionId/messages`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Mensagem do visitante no chat do site', bodySchema: messageSchema,
      handler: async (context) => {
        const session = sessionOf({ siteChat, sessionId: context.params['sessionId'] });
        messageLimiter.consume(`${context.ip}:${session.whatsappNumber}`);
        return { data: await siteChat.post({ session, text: context.body.text }) };
      } }),
    defineRoute({ method: 'GET', path: `${SESSIONS_PATH}/:sessionId/events`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Aviso de mudança na conversa do chat do site (SSE)',
      handler: async (context) => {
        readLimiter.consume(context.ip);
        return { response: changeStream({ siteChat, session: sessionOf({ siteChat, sessionId: context.params['sessionId'] }) }) };
      } }),
  ];
}

// The signed-in guest's own chat (Minha conta): always the same conversation, under the guest's name, marked "Minha conta" in the panel.
export function buildGuestChatRoutes(dependencies: { readonly siteChat: SiteChatService; readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>; readonly guestNameOf: (principal: GuestPrincipal) => Promise<string> }): RouteDefinition[] {
  return [
    defineRoute({ method: 'POST', path: '/v1/public/:slug/guests/me/chat-session', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Conversa da minha área do hóspede no chat',
      handler: async (context) => {
        const principal = await dependencies.guestOf(context);
        startLimiter.consume(`${context.ip}:${principal.guestId}`);
        const sessionId = await dependencies.siteChat.start({ tenantId: principal.tenantId, channel: 'portal', guestAccountId: principal.guestId, profileName: await dependencies.guestNameOf(principal) });
        return { data: { sessionId } };
      } }),
  ];
}
