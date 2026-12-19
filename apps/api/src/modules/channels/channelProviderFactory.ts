// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { BEDS24_API_URL, createBeds24ChannelProvider, type FetchLike } from '@adatechnology/beds24-channel-provider';
import type { ChannelSyncPort } from '@adatechnology/scheduling-contracts';
import { z } from 'zod';

import type { ChannelNewRoom, ChannelRoomContent } from './beds24RoomCreator';
import { ChannelConnectionInvalidError } from './channelConnection.errors';

export type ChannelProviderConfig = { readonly refreshToken: string; readonly propertyId: number; readonly webhookSecret: string };
// The seam for tests: the app builds the Beds24 provider, the suite plugs a fake port (Beds24 is never called in tests).
export type ChannelProviderFactory = (config: ChannelProviderConfig) => ChannelSyncPort;
// The seam for the one write the provider package does not cover (creating rooms); tests plug a fake that adds to the fake account.
export type ChannelRoomCreator = (params: { readonly refreshToken: string; readonly propertyId: number; readonly rooms: readonly ChannelNewRoom[] }) => Promise<void>;

// Same idea for the texts of rooms that already exist.
export type ChannelContentSender = (params: { readonly refreshToken: string; readonly propertyId: number; readonly rooms: readonly ChannelRoomContent[] }) => Promise<void>;

const SETUP_PATH = '/authentication/setup';
const SETUP_TIMEOUT_MS = 20_000;
const HTTP_SERVER_ERROR = 500;
const setupResponseSchema = z.object({ refreshToken: z.string().min(1) });

export function createBeds24ProviderFactory(providerFetch?: FetchLike): ChannelProviderFactory {
  return (config) => createBeds24ChannelProvider({
    credentials: { kind: 'refreshToken', refreshToken: config.refreshToken }, propertyId: config.propertyId, webhookSecret: config.webhookSecret,
    ...(providerFetch ? { fetch: providerFetch } : {}),
  });
}

// The invite code the owner generates in Beds24 (valid 24 h, single use) becomes a refresh token. The provider package covers the token after that; the exchange itself is the one call it has no function for.
export async function exchangeInviteCode(params: { readonly inviteCode: string; readonly providerFetch?: FetchLike | undefined }): Promise<string> {
  const send = params.providerFetch ?? fetch;
  let response: Response;
  try {
    response = await send(`${BEDS24_API_URL}${SETUP_PATH}`, { method: 'GET', headers: { accept: 'application/json', code: params.inviteCode }, signal: AbortSignal.timeout(SETUP_TIMEOUT_MS) });
  } catch {
    throw new ChannelConnectionInvalidError('A Beds24 não respondeu agora. Tente de novo em instantes.');
  }
  if (response.status >= HTTP_SERVER_ERROR) throw new ChannelConnectionInvalidError('A Beds24 não respondeu agora. Tente de novo em instantes.');
  const parsed = setupResponseSchema.safeParse(response.ok ? await response.json().catch(() => undefined) : undefined);
  if (!parsed.success) throw new ChannelConnectionInvalidError('O convite da Beds24 é inválido, já foi usado ou venceu. Gere outro na conta.', [{ path: 'inviteCode', message: 'Convite inválido' }]);
  return parsed.data.refreshToken;
}
