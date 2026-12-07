// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The WhatsApp profile of the official number through the Graph API (no SDK covers it yet): business profile, its photo by resumable upload, and the display-name request Meta reviews.
const DEFAULT_GRAPH_BASE_URL = 'https://graph.facebook.com';
const TIMEOUT_MILLISECONDS = 20_000;

export type MetaBusinessProfile = {
  readonly about: string;
  readonly description: string;
  readonly address: string;
  readonly email: string;
  readonly websites: readonly string[];
  readonly vertical: string;
  readonly profilePictureUrl: string | null;
};

export type MetaDisplayName = {
  readonly verifiedName: string | null;
  readonly nameStatus: string | null;
  readonly newDisplayName: string | null;
  readonly newNameStatus: string | null;
};

export type MetaProfileUpdate = Partial<Omit<MetaBusinessProfile, 'profilePictureUrl'>>;

export class MetaProfileError extends Error {
  constructor(readonly status: number, readonly description: string) {
    super(`graph profile call failed (${status})`);
  }
}

type GatewayConfig = {
  readonly accessToken: string;
  readonly phoneNumberId: string;
  readonly appId: string | undefined;
  readonly apiVersion: string;
  readonly graphBaseUrl?: string | undefined;
  readonly fetch?: typeof fetch | undefined;
};

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function errorDescriptionOf(body: unknown): string {
  const error = (body as { readonly error?: { readonly error_user_msg?: unknown; readonly message?: unknown } } | null)?.error;
  return textOf(error?.error_user_msg) || textOf(error?.message) || 'O WhatsApp recusou o pedido';
}

export function readBusinessProfile(body: unknown): MetaBusinessProfile {
  const first = (body as { readonly data?: readonly unknown[] } | null)?.data?.[0];
  const record = (first as { readonly business_profile?: unknown } | undefined)?.business_profile ?? first;
  const profile = (typeof record === 'object' && record !== null ? record : {}) as Record<string, unknown>;
  const websites = Array.isArray(profile['websites']) ? profile['websites'].filter((site): site is string => typeof site === 'string') : [];
  return {
    about: textOf(profile['about']), description: textOf(profile['description']), address: textOf(profile['address']), email: textOf(profile['email']),
    websites, vertical: textOf(profile['vertical']), profilePictureUrl: textOf(profile['profile_picture_url']) || null,
  };
}

export function createMetaProfileGateway(config: GatewayConfig) {
  const baseUrl = `${(config.graphBaseUrl ?? DEFAULT_GRAPH_BASE_URL).replace(/\/$/, '')}/${config.apiVersion}`;
  const doFetch = config.fetch ?? fetch;
  async function call(request: { readonly method: 'GET' | 'POST'; readonly path: string; readonly body?: string | undefined; readonly headers?: Record<string, string> }): Promise<unknown> {
    let response: Response;
    try {
      response = await doFetch(`${baseUrl}${request.path}`, {
        method: request.method, headers: { authorization: `Bearer ${config.accessToken}`, ...request.headers }, ...(request.body === undefined ? {} : { body: request.body }),
        signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS),
      });
    } catch {
      throw new MetaProfileError(0, 'O WhatsApp não respondeu');
    }
    const body = await response.json().catch(() => null) as unknown;
    if (!response.ok) throw new MetaProfileError(response.status, errorDescriptionOf(body));
    return body;
  }
  const phone = encodeURIComponent(config.phoneNumberId);
  return {
    profile: async (): Promise<MetaBusinessProfile> => readBusinessProfile(await call({ method: 'GET', path: `/${phone}/whatsapp_business_profile?fields=about,address,description,email,profile_picture_url,websites,vertical` })),
    async updateProfile(update: MetaProfileUpdate): Promise<void> {
      await call({ method: 'POST', path: `/${phone}/whatsapp_business_profile`, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', ...update }) });
    },
    async displayName(): Promise<MetaDisplayName> {
      const body = (await call({ method: 'GET', path: `/${phone}?fields=verified_name,name_status,new_display_name,new_name_status` })) as Record<string, unknown>;
      return { verifiedName: textOf(body['verified_name']) || null, nameStatus: textOf(body['name_status']) || null, newDisplayName: textOf(body['new_display_name']) || null, newNameStatus: textOf(body['new_name_status']) || null };
    },
    // Meta reviews the new name (usually 1–2 days, 10 changes per 30 days); once approved the number is registered again by the team.
    async requestDisplayName(name: string): Promise<void> {
      await call({ method: 'POST', path: `/${phone}?new_display_name=${encodeURIComponent(name)}` });
    },
    // Resumable upload: a session on the app, the bytes, then the handle goes into the profile.
    async updatePhoto(params: { readonly bytes: Uint8Array; readonly mimeType: 'image/jpeg' | 'image/png' }): Promise<void> {
      if (!config.appId) throw new MetaProfileError(409, 'Falta o META_APP_ID para trocar a foto');
      const session = (await call({ method: 'POST', path: `/${encodeURIComponent(config.appId)}/uploads?file_name=perfil&file_length=${params.bytes.length}&file_type=${encodeURIComponent(params.mimeType)}` })) as { readonly id?: unknown };
      if (typeof session.id !== 'string' || !session.id.startsWith('upload:')) throw new MetaProfileError(502, 'O WhatsApp não abriu o envio da foto');
      const uploaded = await doFetch(`${baseUrl}/${session.id}`, {
        method: 'POST', headers: { authorization: `OAuth ${config.accessToken}`, file_offset: '0' }, body: params.bytes, signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS),
      }).catch(() => undefined);
      const handle = uploaded?.ok ? ((await uploaded.json().catch(() => null)) as { readonly h?: unknown } | null)?.h : undefined;
      if (typeof handle !== 'string') throw new MetaProfileError(uploaded?.status ?? 0, 'O WhatsApp não recebeu a foto');
      await call({ method: 'POST', path: `/${phone}/whatsapp_business_profile`, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', profile_picture_handle: handle }) });
    },
  };
}

export type MetaProfileGateway = ReturnType<typeof createMetaProfileGateway>;
