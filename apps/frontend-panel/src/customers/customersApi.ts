// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CustomersApi, PaginatedCustomers } from '@adatechnology/customers-ui';

import { authorizedFetch } from '@/api/http';

const CUSTOMERS_URL = '/v1/clients/customers';
const SETTINGS_URL = '/v1/clients/customer-settings';
const GENERIC_ERROR = 'Algo deu errado. Tente de novo.';

type ErrorBody = { readonly error?: { readonly message?: string } };

async function send(params: { readonly url: string; readonly method?: string; readonly body?: unknown }): Promise<Response> {
  const hasBody = params.body !== undefined;
  const response = await authorizedFetch(params.url, {
    method: params.method ?? 'GET',
    ...(hasBody ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params.body) } : {}),
  });
  if (response.ok) return response;
  const body = (await response.json().catch(() => undefined)) as ErrorBody | undefined;
  throw new Error(body?.error?.message ?? GENERIC_ERROR);
}

async function readData<TData>(response: Response): Promise<TData> {
  return ((await response.json()) as { data: TData }).data;
}

function toQuery(params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value));
  const text = query.toString();
  return text ? `?${text}` : '';
}

const customerUrl = (id: string): string => `${CUSTOMERS_URL}/${encodeURIComponent(id)}`;

// customers-ui over the customer-module routes (/v1/clients/*), with the panel's bearer and session renewal.
export const customersApi: CustomersApi = {
  listCustomers: async (params) => (await send({ url: `${CUSTOMERS_URL}${toQuery({ ...params })}` })).json() as Promise<PaginatedCustomers>,
  getCustomer: async (id) => readData(await send({ url: customerUrl(id) })),
  getSettings: async () => readData(await send({ url: SETTINGS_URL })),
  createCustomer: async (input) => readData(await send({ url: CUSTOMERS_URL, method: 'POST', body: input })),
  updateCustomer: async (id, input) => { await send({ url: customerUrl(id), method: 'PATCH', body: input }); },
  setDocument: async (id, document) => { await send({ url: `${customerUrl(id)}/documents`, method: 'PUT', body: document }); },
  addAddress: async (id, address) => readData(await send({ url: `${customerUrl(id)}/addresses`, method: 'POST', body: address })),
  updateAddress: async (id, addressId, address) => readData(await send({ url: `${customerUrl(id)}/addresses/${encodeURIComponent(addressId)}`, method: 'PATCH', body: address })),
  removeAddress: async (id, addressId) => { await send({ url: `${customerUrl(id)}/addresses/${encodeURIComponent(addressId)}`, method: 'DELETE' }); },
  updateSettings: async (input) => readData(await send({ url: SETTINGS_URL, method: 'PUT', body: input })),
};

export type CustomerActivity = {
  readonly reservations: readonly { id: string; code: string; kind: string; requestType: string; packageName: string | null; checkIn: string; checkOut: string | null; status: string }[];
  readonly orders: readonly { id: string; code: string; scheduledFor: string; status: string; totalCents: number }[];
  readonly conversations: readonly { id: string; mode: string; lastActivity: string }[];
  readonly siteAccount: { readonly createdAt: string; readonly cpf?: string } | undefined;
};

export async function fetchCustomerActivity(id: string): Promise<CustomerActivity> {
  return readData(await send({ url: `${customerUrl(id)}/activity` }));
}

export async function backfillCustomers(): Promise<{ identities: number; created: number; linked: number }> {
  return readData(await send({ url: '/v1/clients/backfill', method: 'POST' }));
}

export type CustomerRow = { readonly id: string; readonly name: string | null; readonly email: string | null; readonly phone: string | null; readonly createdAt: string };

export async function searchCustomers(params: Record<string, string | number | undefined>): Promise<{
  data: CustomerRow[]; pagination: { total: number; page: number; perPage: number };
}> {
  return (await send({ url: `/v1/clients/list${toQuery(params)}` })).json();
}
