// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const COMMON_PHOTOS_PER_PAGE = 24;

type PhotoLike = { readonly id: string; readonly altText: string };
type PackageLike = { readonly name: string; readonly details: { readonly content: { readonly includesCommonPhotos: boolean; readonly commonPhotoIds?: readonly string[] | undefined } } };

function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

// Searches the alt text the owner wrote, without caring for case or accents; empty text keeps everything.
export function filterPhotos<TPhoto extends PhotoLike>(photos: readonly TPhoto[], query: string): TPhoto[] {
  const needle = normalize(query);
  return needle === '' ? [...photos] : photos.filter((photo) => normalize(photo.altText).includes(needle));
}

export function pageCount(total: number): number {
  return Math.max(1, Math.ceil(total / COMMON_PHOTOS_PER_PAGE));
}

// A page past the end (after removing the last photos or narrowing the search) falls back to the last one.
export function pageSlice<TItem>(items: readonly TItem[], page: number): { readonly page: number; readonly items: TItem[] } {
  const safePage = Math.min(Math.max(1, page), pageCount(items.length));
  const start = (safePage - 1) * COMMON_PHOTOS_PER_PAGE;
  return { page: safePage, items: items.slice(start, start + COMMON_PHOTOS_PER_PAGE) };
}

// The owner reorders only what is on screen (one page, maybe filtered): the new order fills the same slots in the full list, the rest stays where it was.
export function mergeVisibleOrder(params: { readonly fullIds: readonly string[]; readonly visibleOrder: readonly string[] }): string[] {
  const visible = new Set(params.visibleOrder);
  const queue = [...params.visibleOrder];
  return params.fullIds.map((id) => (visible.has(id) ? (queue.shift() ?? id) : id));
}

export type PhotoUsage = { readonly countByPhoto: ReadonlyMap<string, number>; readonly packagesUsing: number };

// A package that includes the common photos uses all of them, or only the ones it picked.
export function usageOf(params: { readonly photoIds: readonly string[]; readonly packages: readonly PackageLike[] }): PhotoUsage {
  const countByPhoto = new Map<string, number>(params.photoIds.map((id) => [id, 0]));
  let packagesUsing = 0;
  for (const pack of params.packages) {
    const { includesCommonPhotos, commonPhotoIds } = pack.details.content;
    if (!includesCommonPhotos) continue;
    packagesUsing += 1;
    for (const id of commonPhotoIds ?? params.photoIds) if (countByPhoto.has(id)) countByPhoto.set(id, (countByPhoto.get(id) ?? 0) + 1);
  }
  return { countByPhoto, packagesUsing };
}

export function describeUsage(count: number): string {
  return count === 0 ? 'Não usada em nenhum pacote' : count === 1 ? 'Usada em 1 pacote' : `Usada em ${count} pacotes`;
}
