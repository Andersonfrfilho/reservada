// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export function buildTenantMediaUrl(params: { readonly slug: string; readonly mediaId: string }): string {
  return `/v1/public/${params.slug}/media/${params.mediaId}`;
}
