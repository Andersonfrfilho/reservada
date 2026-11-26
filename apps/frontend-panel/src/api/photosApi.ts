// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type PhotoKind = 'hero' | 'gallery';
export type SitePhoto = { readonly id: string; readonly url: string };
export type SitePhotos = Readonly<Record<PhotoKind, SitePhoto[]>>;

export function getPhotos(): Promise<SitePhotos> { return request('/settings/photos'); }

export function uploadPhoto(params: { readonly kind: PhotoKind; readonly file: File }): Promise<SitePhotos> {
  const formData = new FormData();
  formData.append('file', params.file);
  return request(`/settings/photos/${params.kind}`, { method: 'POST', formData });
}

export function reorderPhotos(params: { readonly kind: PhotoKind; readonly ids: readonly string[] }): Promise<SitePhotos> {
  return request(`/settings/photos/${params.kind}`, { method: 'PUT', body: { ids: params.ids } });
}

export function removePhoto(params: { readonly kind: PhotoKind; readonly id: string }): Promise<SitePhotos> {
  return request(`/settings/photos/${params.kind}/${params.id}`, { method: 'DELETE' });
}

export function removePhotos(params: { readonly kind: PhotoKind; readonly ids: readonly string[] }): Promise<SitePhotos> {
  return request(`/settings/photos/${params.kind}/remove`, { method: 'POST', body: { ids: params.ids } });
}

export function movePhotos(params: { readonly kind: PhotoKind; readonly to: PhotoKind; readonly ids: readonly string[] }): Promise<SitePhotos> {
  return request(`/settings/photos/${params.kind}/move`, { method: 'POST', body: { ids: params.ids, to: params.to } });
}
