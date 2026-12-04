// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHANNEL_SYNC_ERROR_CODES, ChannelSyncError } from '@adatechnology/scheduling-contracts';

// One fixed pt-BR sentence per cause: the provider's own text is never stored or shown.
export function describeChannelFailure(error: unknown): { readonly message: string; readonly isTemporary: boolean } {
  if (!(error instanceof ChannelSyncError)) return { message: 'Falha inesperada ao falar com a Beds24', isTemporary: true };
  if (error.code === CHANNEL_SYNC_ERROR_CODES.UNAUTHORIZED) return { message: 'A Beds24 recusou o acesso: gere um novo convite e conecte de novo', isTemporary: false };
  if (error.code === CHANNEL_SYNC_ERROR_CODES.RATE_LIMITED) return { message: 'A cota de chamadas da Beds24 acabou; o envio tenta de novo sozinho', isTemporary: true };
  if (error.isTemporary) return { message: 'A Beds24 não respondeu; o envio tenta de novo sozinho', isTemporary: true };
  return { message: 'A Beds24 recusou o envio: confira as ligações entre unidades e quartos', isTemporary: false };
}
