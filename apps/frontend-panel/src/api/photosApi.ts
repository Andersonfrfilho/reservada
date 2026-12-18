// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type PhotoKind = 'hero' | 'gallery' | 'restaurant' | 'common';
export type PhotoEdit = Readonly<Record<string, unknown>>;
// `url` is the current version, `originalUrl` the untouched upload; `edit` reopens the editor on the original.
export type SitePhoto = {
  readonly id: string;
  readonly url: string;
  readonly originalUrl: string;
  readonly altText: string;
  readonly focalPoint: { readonly x: number; readonly y: number };
  readonly versionCount: number;
  readonly isEdited: boolean;
  readonly edit: PhotoEdit | null;
};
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

export function saveEditedPhoto(params: { readonly kind: PhotoKind; readonly id: string; readonly file: File; readonly edit: PhotoEdit }): Promise<SitePhotos> {
  const formData = new FormData();
  formData.append('file', params.file);
  formData.append('edit', JSON.stringify(params.edit));
  return request(`/settings/photos/${params.kind}/${params.id}/versions`, { method: 'POST', formData });
}

export function revertPhoto(params: { readonly kind: PhotoKind; readonly id: string }): Promise<SitePhotos> {
  return request(`/settings/photos/${params.kind}/${params.id}/revert`, { method: 'POST' });
}

export function removePhotos(params: { readonly kind: PhotoKind; readonly ids: readonly string[] }): Promise<SitePhotos> {
  return request(`/settings/photos/${params.kind}/remove`, { method: 'POST', body: { ids: params.ids } });
}

export function movePhotos(params: { readonly kind: PhotoKind; readonly to: PhotoKind; readonly ids: readonly string[] }): Promise<SitePhotos> {
  return request(`/settings/photos/${params.kind}/move`, { method: 'POST', body: { ids: params.ids, to: params.to } });
}
