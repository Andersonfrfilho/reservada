// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Creating rooms is the one Beds24 write the provider package has no function for (its port only reads rooms and pushes
// the calendar). Two calls of the API V2: the refresh token becomes a short access token, then `POST /properties` adds the
// rooms to the connected property (an item without `id` is created). The new ids are read back by `listRooms`.
import { BEDS24_API_URL, type FetchLike } from '@adatechnology/beds24-channel-provider';
import { z } from 'zod';

import { ChannelConnectionInvalidError } from './channelConnection.errors';

export type ChannelNewRoom = { readonly name: string; readonly maximumGuests: number | undefined };

const TOKEN_PATH = '/authentication/token';
const PROPERTIES_PATH = '/properties';
const REQUEST_TIMEOUT_MS = 20_000;
const HTTP_SERVER_ERROR = 500;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
// Beds24 caps a room name; a longer package name is cut (the link keeps both apart, not the name).
export const ROOM_NAME_MAXIMUM_LENGTH = 50;

const tokenSchema = z.object({ token: z.string().min(1) });
const postResultSchema = z.array(z.object({
  success: z.boolean(),
  errors: z.array(z.object({ field: z.string().nullish(), message: z.string().nullish() })).nullish(),
}));

const UNREACHABLE = 'A Beds24 não respondeu agora. Tente de novo em instantes.';
const NO_PERMISSION = 'A Beds24 recusou criar quartos: gere um convite novo com permissão de escrita em propriedades (write:properties) e conecte de novo.';

async function send(params: { readonly fetcher: FetchLike; readonly url: string; readonly init: RequestInit }): Promise<Response> {
  try {
    return await params.fetcher(params.url, { ...params.init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch {
    throw new ChannelConnectionInvalidError(UNREACHABLE);
  }
}

function refuseOnStatus(response: Response): void {
  if (response.status >= HTTP_SERVER_ERROR) throw new ChannelConnectionInvalidError(UNREACHABLE);
  if (response.status === HTTP_UNAUTHORIZED || response.status === HTTP_FORBIDDEN) throw new ChannelConnectionInvalidError(NO_PERMISSION);
}

// Both writes are the same call: the refresh token becomes a short access token, then `POST /properties` with room types
// (an item with `id` is updated, one without is created). `failure` is the start of the message when Beds24 refuses.
async function postRoomTypes(params: {
  readonly refreshToken: string; readonly propertyId: number; readonly roomTypes: readonly Record<string, unknown>[]; readonly failure: string; readonly providerFetch?: FetchLike | undefined;
}): Promise<void> {
  const fetcher = params.providerFetch ?? fetch;
  const tokenResponse = await send({ fetcher, url: `${BEDS24_API_URL}${TOKEN_PATH}`, init: { method: 'GET', headers: { accept: 'application/json', refreshToken: params.refreshToken } } });
  refuseOnStatus(tokenResponse);
  const token = tokenSchema.safeParse(tokenResponse.ok ? await tokenResponse.json().catch(() => undefined) : undefined);
  if (!token.success) throw new ChannelConnectionInvalidError('A Beds24 recusou a conexão guardada. Conecte a conta de novo.');
  const body = [{ id: params.propertyId, roomTypes: params.roomTypes }];
  const response = await send({
    fetcher, url: `${BEDS24_API_URL}${PROPERTIES_PATH}`,
    init: { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json', token: token.data.token }, body: JSON.stringify(body) },
  });
  refuseOnStatus(response);
  const result = postResultSchema.safeParse(await response.json().catch(() => undefined));
  if (!response.ok || !result.success || result.data.some((item) => !item.success)) {
    const reasons = result.success ? result.data.flatMap((item) => item.errors ?? []).map((error) => error.message).filter((message): message is string => Boolean(message)) : [];
    throw new ChannelConnectionInvalidError(`${params.failure}${reasons.length > 0 ? `: ${reasons.slice(0, 3).join('; ')}` : '.'}`);
  }
}

export async function createBeds24Rooms(params: {
  readonly refreshToken: string; readonly propertyId: number; readonly rooms: readonly ChannelNewRoom[]; readonly providerFetch?: FetchLike | undefined;
}): Promise<void> {
  if (params.rooms.length === 0) return;
  await postRoomTypes({
    refreshToken: params.refreshToken, propertyId: params.propertyId, providerFetch: params.providerFetch, failure: 'A Beds24 não criou os quartos',
    roomTypes: params.rooms.map((room) => ({ name: room.name.slice(0, ROOM_NAME_MAXIMUM_LENGTH), qty: 1, ...(room.maximumGuests ? { maxPeople: room.maximumGuests } : {}) })),
  });
}

// What Beds24 shows (and sends to Airbnb with the sync type "Everything") for one room, in Portuguese.
export type ChannelRoomTexts = {
  readonly displayName: string; readonly roomDescription: string; readonly contentHeadline: string; readonly contentDescription: string;
};
export type ChannelRoomContent = { readonly externalRoomId: string; readonly texts: ChannelRoomTexts };
const CONTENT_LANGUAGE = 'pt';

// Updates the texts of rooms that already exist (the id comes from the link); nothing else of the room is touched.
export async function updateBeds24RoomContent(params: {
  readonly refreshToken: string; readonly propertyId: number; readonly rooms: readonly ChannelRoomContent[]; readonly providerFetch?: FetchLike | undefined;
}): Promise<void> {
  if (params.rooms.length === 0) return;
  await postRoomTypes({
    refreshToken: params.refreshToken, propertyId: params.propertyId, providerFetch: params.providerFetch, failure: 'A Beds24 não atualizou os textos dos quartos',
    roomTypes: params.rooms.map((room) => ({ id: Number(room.externalRoomId), texts: [{ language: CONTENT_LANGUAGE, ...room.texts }] })),
  });
}
