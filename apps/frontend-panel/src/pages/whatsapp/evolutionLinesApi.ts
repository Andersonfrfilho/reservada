// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from '@/api/http';

export type EvolutionLineState = 'open' | 'connecting' | 'close' | 'unknown';
export type EvolutionLine = {
  readonly id: string;
  readonly label: string;
  readonly state: EvolutionLineState;
  readonly numberLastDigits: string | null;
  readonly connectedAt: string | null;
  readonly needsReconnect: boolean;
  readonly createdAt: string;
};
export type EvolutionLines = { readonly isConfigured: boolean; readonly lines: readonly EvolutionLine[] };
export type EvolutionQr = { readonly state: EvolutionLineState; readonly qrBase64: string | null; readonly pairingCode: string | null };

const PATH = '/whatsapp/evolution-lines';

export const evolutionLinesApi = {
  list: (): Promise<EvolutionLines> => request<EvolutionLines>(PATH),
  create: (label: string): Promise<EvolutionLine> => request<EvolutionLine>(PATH, { method: 'POST', body: { label } }),
  qrCode: (lineId: string): Promise<EvolutionQr> => request<EvolutionQr>(`${PATH}/${lineId}/qr-code`),
  disconnect: (lineId: string): Promise<EvolutionLine> => request<EvolutionLine>(`${PATH}/${lineId}/disconnect`, { method: 'POST' }),
};

export const evolutionLineProfileApi = {
  rename: (lineId: string, name: string): Promise<EvolutionLine> => request<EvolutionLine>(`${PATH}/${lineId}/profile-name`, { method: 'PUT', body: { name } }),
  photo: (lineId: string, file: File): Promise<EvolutionLine> => {
    const formData = new FormData();
    formData.append('file', file);
    return request<EvolutionLine>(`${PATH}/${lineId}/profile-photo`, { method: 'PUT', formData });
  },
};
