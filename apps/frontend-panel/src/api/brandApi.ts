// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type BrandSlot = 'logo' | 'mark' | 'light' | 'favicon' | 'assistantAvatar' | 'assistantFigure';
export type BrandUrls = Readonly<Record<'logoUrl' | 'markUrl' | 'lightUrl' | 'faviconUrl' | 'assistantAvatarUrl' | 'assistantFigureUrl', string | null>>;

export function getBrand(): Promise<BrandUrls> { return request('/settings/brand'); }

export function uploadBrandImage(params: { readonly slot: BrandSlot; readonly file: File }): Promise<BrandUrls> {
  const formData = new FormData();
  formData.append('file', params.file);
  return request(`/settings/brand/${params.slot}`, { method: 'POST', formData });
}

export function removeBrandImage(slot: BrandSlot): Promise<BrandUrls> {
  return request(`/settings/brand/${slot}`, { method: 'DELETE' });
}
