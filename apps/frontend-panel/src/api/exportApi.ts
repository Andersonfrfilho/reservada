// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ApiError, authorizedFetch, type ApiErrorBody } from './http';

export const EXPORT_FORMAT = { CSV: 'csv', XLSX: 'xlsx' } as const;
export type ExportFormat = (typeof EXPORT_FORMAT)[keyof typeof EXPORT_FORMAT];
export const EXPORT_SCOPE = { ALL: 'all', PAGE: 'page' } as const;
export type ExportScope = (typeof EXPORT_SCOPE)[keyof typeof EXPORT_SCOPE];

export type ExportRequest = {
  // Server area: `reservations`, `orders`, `customers`, `audit`, `documents`, `staff`.
  readonly area: string;
  readonly format: ExportFormat;
  readonly scope: ExportScope;
  // The same filters, sort and page the list is showing.
  readonly query: Readonly<Record<string, string | number | undefined>>;
};

function buildExportUrl(request: ExportRequest): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(request.query)) if (value !== undefined && value !== '') params.set(key, String(value));
  params.set('format', request.format);
  params.set('scope', request.scope);
  return `/v1/exports/${request.area}?${params.toString()}`;
}

async function readError(response: Response): Promise<ApiError> {
  const payload: unknown = await response.json().catch(() => undefined);
  const error = (payload as { error?: ApiErrorBody } | undefined)?.error;
  return new ApiError(response.status, error ?? { code: 'UNKNOWN', message: 'Não foi possível gerar a planilha. Tente de novo.' });
}

function fileNameOf(response: Response, request: ExportRequest): string {
  const header = response.headers.get('content-disposition') ?? '';
  return /filename="([^"]+)"/.exec(header)?.[1] ?? `${request.area}.${request.format}`;
}

// Asks the server for the file (it is generated there, with the list's own filters) and hands it to the browser as a download.
export async function downloadListExport(request: ExportRequest): Promise<void> {
  const response = await authorizedFetch(buildExportUrl(request));
  if (!response.ok) throw await readError(response);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(await response.blob());
  link.download = fileNameOf(response, request);
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 0);
}
