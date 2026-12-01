// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

const logger = createLogger('whatsapp.templates');
const CACHE_MILLISECONDS = 10 * 60_000;
const REQUEST_TIMEOUT_MILLISECONDS = 5_000;
const APPROVED = 'APPROVED';

const templatesPageSchema = z.object({ data: z.array(z.object({ name: z.string(), status: z.string(), language: z.string() })) });

export type ApprovedTemplatesSource = { readonly approvedNames: () => Promise<ReadonlySet<string> | undefined> };

// The names Meta approved in the company's WhatsApp account. `undefined` = unknown (no account configured or Meta unreachable):
// the panel then lists the catalog and Meta answers the send.
export function createApprovedTemplatesSource(params: {
  readonly wabaId: string | undefined; readonly accessToken: string | undefined; readonly apiVersion: string; readonly fetcher?: typeof fetch;
}): ApprovedTemplatesSource {
  let cached: { readonly names: ReadonlySet<string>; readonly at: number } | undefined;
  const fetcher = params.fetcher ?? fetch;
  return {
    approvedNames: async () => {
      if (!params.wabaId || !params.accessToken) return undefined;
      if (cached && Date.now() - cached.at < CACHE_MILLISECONDS) return cached.names;
      try {
        const url = `https://graph.facebook.com/${params.apiVersion}/${params.wabaId}/message_templates?fields=name,status,language&limit=200`;
        const response = await fetcher(url, { headers: { authorization: `Bearer ${params.accessToken}` }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const page = templatesPageSchema.parse(await response.json());
        cached = { names: new Set(page.data.filter((template) => template.status === APPROVED).map((template) => template.name)), at: Date.now() };
        return cached.names;
      } catch (error: unknown) {
        logger.warn('approved templates not read', { error: describeError(error) });
        return undefined;
      }
    },
  };
}
