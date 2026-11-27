// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request, requestPaged } from './http';
import type { Pagination } from './types';

export type Campaign = {
  readonly title: string;
  readonly text: string;
  readonly discountPercent: number;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  readonly couponCode: string;
  readonly isActive: boolean;
  readonly isAutomatic: boolean;
  readonly terms: string;
  readonly leadTag: string;
  readonly leadCount: number;
};

export type CampaignInput = Omit<Campaign, 'leadCount'>;

export type CampaignLead = {
  readonly id: string;
  readonly name: string | null;
  readonly phoneFormatted: string;
  readonly email: string;
  readonly couponCode: string;
  readonly createdAt: string;
};

export function getCampaign(): Promise<Campaign> {
  return request('/campaigns/coupon');
}

export function saveCampaign(input: CampaignInput): Promise<Campaign> {
  return request('/campaigns/coupon', { method: 'PUT', body: input });
}

export function listCampaignLeads(query: Readonly<Record<string, string | number | undefined>>): Promise<{ data: CampaignLead[]; pagination: Pagination }> {
  return requestPaged('/campaigns/leads', query);
}
