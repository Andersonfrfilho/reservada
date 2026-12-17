// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { t } from '../i18n/messages';
import { ApiError } from './ApiError';
import { withSiteLocale } from './request';

function failureKey(status: number): string {
  if (status === 401 || status === 403) return 'showcase.stays.invoiceDownloadSession';
  if (status === 404) return 'showcase.stays.invoiceDownloadNotFound';
  if (status === 429) return 'showcase.stays.invoiceDownloadRateLimited';
  return 'showcase.stays.invoiceDownloadFailed';
}

// Authenticated fetch + saved blob: an error answer never replaces the page with its JSON.
export async function downloadInvoiceFile(params: { readonly url: string; readonly fileName: string }): Promise<void> {
  let response: Response;
  try {
    response = await fetch(withSiteLocale(params.url), { credentials: 'include' });
  } catch {
    throw new ApiError({ status: 0, code: 'NETWORK_ERROR', message: t('common.errors.NETWORK_ERROR') });
  }
  if (!response.ok) throw new ApiError({ status: response.status, code: 'INVOICE_DOWNLOAD_FAILED', message: t(failureKey(response.status)) });
  const objectUrl = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = params.fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}
