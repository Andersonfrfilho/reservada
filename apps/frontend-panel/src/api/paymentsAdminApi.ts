// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Charge, ChargeDetailData, ListChargesParams, Paginated, PaymentsAdminApi } from '@adatechnology/payments-ui';

import { request, requestRaw } from './http';

const CHARGES_PATH = '/payments/charges';

function listChargesQuery(params: ListChargesParams): Record<string, string | number | undefined> {
  return {
    page: params.page, pageSize: params.pageSize, reference: params.reference, search: params.search || undefined, sort: params.sort, order: params.order,
    statuses: params.statuses?.length ? params.statuses.join(',') : undefined, kinds: params.kinds?.length ? params.kinds.join(',') : undefined,
  };
}

// The payments screens of the SDK over the panel's own routes: list, detail, cancel, the two-person refund and the front desk with its receipt.
export const paymentsAdminApi: PaymentsAdminApi = {
  listCharges: (params) => requestRaw<Paginated<Charge>>(CHARGES_PATH, { query: listChargesQuery(params) }),
  getCharge: (id) => request<ChargeDetailData>(`${CHARGES_PATH}/${id}`),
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
  getReceiptUrl: async (chargeId) => (await request<{ readonly url: string }>(`${CHARGES_PATH}/${chargeId}/receipt-url`)).url,
};
