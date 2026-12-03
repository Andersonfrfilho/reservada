// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

const logger = createLogger('whatsapp.templates');
const CACHE_MILLISECONDS = 10 * 60_000;
const FAILURE_CACHE_MILLISECONDS = 60_000;
const REQUEST_TIMEOUT_MILLISECONDS = 5_000;
const APPROVED = 'APPROVED';

const templatesPageSchema = z.object({ data: z.array(z.object({ name: z.string(), status: z.string(), language: z.string(), category: z.string().optional() })) });

export type ApprovedTemplatesSource = {
  readonly approvedNames: () => Promise<ReadonlySet<string> | undefined>;
  // The Meta language codes (`pt_BR`, `en_US`) approved for one template name; `undefined` = unknown, like `approvedNames`.
  readonly approvedLanguages: (templateName: string) => Promise<ReadonlySet<string> | undefined>;
  // Meta's category of each approved template (UTILITY, MARKETING); empty when unknown.
  readonly categories: () => Promise<ReadonlyMap<string, string>>;
};

// The names Meta approved in the company's WhatsApp account. `undefined` = unknown (no account configured or Meta unreachable):
// the panel then lists the catalog and Meta answers the send.
export function createApprovedTemplatesSource(params: {
  readonly wabaId: string | undefined; readonly accessToken: string | undefined; readonly apiVersion: string; readonly fetcher?: typeof fetch;
}): ApprovedTemplatesSource {
  let cached: { readonly names: ReadonlySet<string>; readonly languages: ReadonlyMap<string, ReadonlySet<string>>; readonly categories: ReadonlyMap<string, string>; readonly at: number } | undefined;
  let failedAt: number | undefined;
  const fetcher = params.fetcher ?? fetch;
  const source: ApprovedTemplatesSource = {
    categories: async () => ((await source.approvedNames()) === undefined ? new Map() : cached?.categories ?? new Map()),
    approvedLanguages: async (templateName) => ((await source.approvedNames()) === undefined ? undefined : cached?.languages.get(templateName) ?? new Set()),
    approvedNames: async () => {
      if (!params.wabaId || !params.accessToken) return undefined;
      if (cached && Date.now() - cached.at < CACHE_MILLISECONDS) return cached.names;
      if (failedAt !== undefined && Date.now() - failedAt < FAILURE_CACHE_MILLISECONDS) return undefined;
      try {
        const url = `https://graph.facebook.com/${params.apiVersion}/${params.wabaId}/message_templates?fields=name,status,language,category&limit=200`;
        const response = await fetcher(url, { headers: { authorization: `Bearer ${params.accessToken}` }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const page = templatesPageSchema.parse(await response.json());
        const approved = page.data.filter((template) => template.status === APPROVED);
        const languages = new Map<string, Set<string>>();
        for (const template of approved) languages.set(template.name, (languages.get(template.name) ?? new Set()).add(template.language));
        cached = { names: new Set(approved.map((template) => template.name)), languages, categories: new Map(approved.map((template) => [template.name, template.category ?? ''])), at: Date.now() };
        failedAt = undefined;
        return cached.names;
      } catch (error: unknown) {
        failedAt = Date.now();
        logger.warn('approved templates not read', { error: describeError(error) });
        return undefined;
      }
    },
  };
  return source;
}
