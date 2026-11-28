// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CouponsAdminApi, ListRecordsParams } from '@adatechnology/coupons-ui';

import { authorizedFetch } from '@/api/http';

const CAMPAIGNS_URL = '/v1/coupons/campaigns';

type ErrorBody = { readonly error?: { readonly message?: string } };

async function send(params: { readonly url: string; readonly init?: RequestInit }): Promise<Response> {
  const response = await authorizedFetch(params.url, params.init);
  if (response.ok) return response;
  const body = (await response.json().catch(() => undefined)) as ErrorBody | undefined;
  throw new Error(body?.error?.message ?? 'Algo deu errado. Tente de novo.');
}

async function readData<TData>(response: Response): Promise<TData> {
  return ((await response.json()) as { data: TData }).data;
}

function jsonInit(params: { readonly method: string; readonly body?: unknown }): RequestInit {
  if (params.body === undefined) return { method: params.method };
  return { method: params.method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params.body) };
}

function toQuery(params: Record<string, string | number | boolean | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value));
  const text = query.toString();
  return text ? `?${text}` : '';
}

function recordQuery(params: Partial<ListRecordsParams>): Record<string, string | number | boolean | undefined> {
  return {
    page: params.page, pageSize: params.pageSize, search: params.search, order: params.order,
    status: params.statuses?.join(','), unassigned: params.unassigned === true ? true : undefined, from: params.from, to: params.to,
  };
}

// coupons-ui over the coupon-module admin routes (/v1/coupons/campaigns*), with the panel's bearer and session renewal.
export const couponsAdminApi: CouponsAdminApi = {
  listCampaigns: async (params) => (await send({ url: `${CAMPAIGNS_URL}${toQuery({
    page: params.page, pageSize: params.pageSize, search: params.search, state: params.states?.join(','), sort: params.sort, order: params.order,
  })}` })).json(),
  getCampaign: async (id) => readData(await send({ url: `${CAMPAIGNS_URL}/${id}` })),
  createCampaign: async (input) => readData(await send({ url: CAMPAIGNS_URL, init: jsonInit({ method: 'POST', body: input }) })),
  updateCampaign: async (id, input) => readData(await send({ url: `${CAMPAIGNS_URL}/${id}`, init: jsonInit({ method: 'PATCH', body: input }) })),
  removeCampaign: async (id) => { await send({ url: `${CAMPAIGNS_URL}/${id}`, init: jsonInit({ method: 'DELETE' }) }); },
  getReport: async (id) => readData(await send({ url: `${CAMPAIGNS_URL}/${id}/report` })),
  listCoupons: async (campaignId, params) => (await send({ url: `${CAMPAIGNS_URL}/${campaignId}/codes${toQuery(recordQuery(params))}` })).json(),
  generateCodes: async (campaignId, input) => readData(await send({ url: `${CAMPAIGNS_URL}/${campaignId}/codes`, init: jsonInit({ method: 'POST', body: input }) })),
  setCouponStatus: async (campaignId, couponId, status) => readData(await send({ url: `${CAMPAIGNS_URL}/${campaignId}/codes/${couponId}`, init: jsonInit({ method: 'PATCH', body: { status } }) })),
  listLeads: async (campaignId, params) => (await send({ url: `${CAMPAIGNS_URL}/${campaignId}/leads${toQuery(recordQuery(params))}` })).json(),
  listRedemptions: async (campaignId, params) => (await send({ url: `${CAMPAIGNS_URL}/${campaignId}/redemptions${toQuery(recordQuery(params))}` })).json(),
  exportRecords: async (request) => {
    const segment = request.kind === 'coupons' ? 'codes' : request.kind;
    const response = await send({ url: `${CAMPAIGNS_URL}/${request.campaignId}/${segment}/export${toQuery({ ...recordQuery(request.filters), format: request.format })}` });
    return response.blob();
  },
};

const READ_ONLY_MESSAGE = 'Seu perfil só consulta as campanhas.';

// The front desk only reads campaigns and their contacts: no other method, no export (the module refuses them as well).
export const couponsReadOnlyApi: CouponsAdminApi = {
  listCampaigns: couponsAdminApi.listCampaigns,
  getCampaign: couponsAdminApi.getCampaign,
  listLeads: async (campaignId, params) => (await send({ url: `${CAMPAIGNS_URL}/${campaignId}/leads${toQuery(recordQuery(params))}` })).json(),
  createCampaign: () => Promise.reject(new Error(READ_ONLY_MESSAGE)),
  updateCampaign: () => Promise.reject(new Error(READ_ONLY_MESSAGE)),
};
