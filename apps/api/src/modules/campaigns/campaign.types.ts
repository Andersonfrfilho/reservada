// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export type CampaignView = {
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

export type SaveCampaignParams = {
  readonly tenantId: string;
  readonly input: {
    readonly title: string;
    readonly text: string;
    readonly discountPercent: number;
    readonly validFrom: string | null;
    readonly validTo: string | null;
    // Empty: the system generates one on the first save and keeps it afterwards.
    readonly couponCode: string;
    readonly isActive: boolean;
    readonly isAutomatic: boolean;
    readonly terms: string;
    readonly leadTag: string;
  };
};

// What the site banner needs; the coupon code itself is only given to who leaves the contact.
export type PublicCampaign = {
  readonly title: string;
  readonly text: string;
  readonly discountPercent: number;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  readonly isAutomatic: boolean;
  readonly terms: string;
};

export type CaptureLeadParams = {
  readonly tenantId: string;
  readonly timezone: string;
  readonly lead: { readonly name: string | null; readonly phone: string; readonly email: string };
  readonly now?: Date;
};

export type CaptureLeadResult = {
  readonly couponCode: string;
  readonly discountPercent: number;
  readonly validTo: string | null;
  // False when the person was already registered: nothing new is stored or sent, the answer stays the same.
  readonly isNew: boolean;
  readonly leadId: string | undefined;
};

export type LeadView = {
  readonly id: string;
  readonly name: string | null;
  readonly phone: string;
  readonly phoneFormatted: string;
  readonly email: string;
  readonly couponCode: string;
  readonly createdAt: string;
};

export type ListLeadsParams = {
  readonly tenantId: string;
  readonly search?: string | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly sortBy?: string | undefined;
  readonly sortDirection?: 'asc' | 'desc' | undefined;
  readonly page: number;
  readonly perPage: number;
};

export type ValidCoupon = { readonly couponCode: string; readonly discountPercent: number };
