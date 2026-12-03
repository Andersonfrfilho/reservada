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

// The payments screens of the SDK over the panel's own routes: list, detail and cancel today; refunds and desk records come with their routes.
export const paymentsAdminApi: PaymentsAdminApi = {
  listCharges: (params) => requestRaw<Paginated<Charge>>(CHARGES_PATH, { query: listChargesQuery(params) }),
  getCharge: (id) => request<ChargeDetailData>(`${CHARGES_PATH}/${id}`),
  cancelCharge: async (id) => { await request(`${CHARGES_PATH}/${id}/cancel`, { method: 'POST' }); },
};
