// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Charge, ChargeDetailData, ListChargesParams, ListWebhookEventsParams, Paginated, PaymentsAdminApi, WebhookEvent } from '@adatechnology/payments-ui';

import { downloadListExport } from './exportApi';
import { request, requestRaw } from './http';

const CHARGES_PATH = '/payments/charges';

function listChargesQuery(params: ListChargesParams): Record<string, string | number | undefined> {
  return {
    page: params.page, pageSize: params.pageSize, reference: params.reference, search: params.search || undefined, sort: params.sort, order: params.order,
    statuses: params.statuses?.length ? params.statuses.join(',') : undefined, kinds: params.kinds?.length ? params.kinds.join(',') : undefined,
  };
}

// The server adds, to the SDK's notice, the plain-language reason and the reservation code (never the stored error text).
export type ReservadaWebhookNotice = WebhookEvent & { readonly reason: string; readonly reservationCode: string | null };

function noticesQuery(params: ListWebhookEventsParams): Record<string, string | number | undefined> {
  return { page: params.page, pageSize: params.pageSize, search: params.search || undefined, statuses: params.statuses?.length ? params.statuses.join(',') : undefined };
}

// The payments screens of the SDK over the panel's own routes: list, detail, cancel, the two-person refund and the front desk with its receipt.
export const paymentsAdminApi: PaymentsAdminApi = {
  listCharges: (params) => requestRaw<Paginated<Charge>>(CHARGES_PATH, { query: listChargesQuery(params) }),
  getCharge: (id) => request<ChargeDetailData>(`${CHARGES_PATH}/${id}`),
  // The guest gets the e-mail again with the button to pay in the guest area (an open charge only; the API answers 400 otherwise).
  resendCharge: async (id) => { await request(`${CHARGES_PATH}/${id}/resend`, { method: 'POST' }); },
  // Generated on the server with the list's own filters; "só esta página" sends the ids on the screen.
  exportCharges: async (exportRequest) => {
    const { page: _page, pageSize: _pageSize, ...filters } = listChargesQuery({ ...exportRequest.filters, page: 1, pageSize: 1 });
    const query = exportRequest.scope === 'page' ? { ...filters, ids: exportRequest.charges.map((charge) => charge.id).join(','), pageSize: Math.max(1, exportRequest.charges.length) } : filters;
    await downloadListExport({ area: 'charges', format: exportRequest.format, scope: 'all', query });
  },
  cancelCharge: async (id) => { await request(`${CHARGES_PATH}/${id}/cancel`, { method: 'POST' }); },
  // The team proposes; only the owner approves (another person than the proposer) and sends: the panel hides nothing, the API answers 403.
  proposeRefund: async (chargeId, input) => { await request(`${CHARGES_PATH}/${chargeId}/refunds`, { method: 'POST', body: input }); },
  approveRefund: async (chargeId, refundId) => { await request(`${CHARGES_PATH}/${chargeId}/refunds/${refundId}/approve`, { method: 'POST' }); },
  sendRefund: async (chargeId, refundId) => { await request(`${CHARGES_PATH}/${chargeId}/refunds/${refundId}/send`, { method: 'POST' }); },
  retryRefund: async (chargeId, refundId) => { await request(`${CHARGES_PATH}/${chargeId}/refunds/${refundId}/retry`, { method: 'POST' }); },
  reconcileRefund: async (chargeId, refundId) => { await request(`${CHARGES_PATH}/${chargeId}/refunds/${refundId}/reconcile`, { method: 'POST' }); },
  // Front desk: debit, cash or transfer, the receipt in the company's private bucket and opened by a 5-minute signed link.
  recordDeskCharge: async (input) => { await request(`${CHARGES_PATH}/desk`, { method: 'POST', body: input }); },
  uploadReceipt: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<{ readonly objectKey: string }>('/payments/receipts', { method: 'POST', formData });
  },
  // Payment notices from Stripe that did not settle: by page on the server, processed again one by one (the SDK runs the bulk and shows the summary).
  listWebhookEvents: async (params) => {
    const page = await requestRaw<Paginated<ReservadaWebhookNotice>>('/payments/webhook-notices', { query: noticesQuery(params) });
    return { ...page, data: page.data.map((notice) => ({ ...notice, reference: notice.reservationCode ? `Reserva ${notice.reservationCode}` : notice.reference })) };
  },
  reprocessWebhookEvent: async (id) => { await request(`/payments/webhook-events/${id}/reprocess`, { method: 'POST' }); },
  getReceiptUrl: async (chargeId) => (await request<{ readonly url: string }>(`${CHARGES_PATH}/${chargeId}/receipt-url`)).url,
};
