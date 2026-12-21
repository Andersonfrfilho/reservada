// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SiteSegmentSetting } from '@/api/types';

import { RESERVED_SEGMENT_SLUGS, SEGMENT_SLUG_PATTERN } from '../../../../../api/src/shared/site/segmentSlugs';

export const MAXIMUM_SEGMENTS = 12;
export const MAXIMUM_SEGMENT_PACKAGES = 30;
export const SEGMENT_LIMITS = { title: 80, intro: 600, seoTitle: 70, seoDescription: 160 } as const;

export function slugProblem(slug: string): string | undefined {
  const value = slug.trim();
  if (!SEGMENT_SLUG_PATTERN.test(value)) return 'Use de 2 a 40 letras minúsculas, números e hífen (sem começar nem terminar com hífen).';
  if (RESERVED_SEGMENT_SLUGS.has(value)) return 'Este endereço já é usado pelo site. Escolha outro.';
  return undefined;
}

// Suggests an address from the title: no accents, lowercase, hyphens.
export function slugFromTitle(title: string): string {
  return title.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '');
}

// Package ids a segment still lists but the catalog no longer has (deleted after the segment was saved).
export function orphanPackageIds(segment: SiteSegmentSetting, knownIds: ReadonlySet<string>): string[] {
  return segment.packageIds.filter((id) => !knownIds.has(id));
}

export function newSegment(): SiteSegmentSetting {
  return { id: crypto.randomUUID(), slug: '', isEnabled: false, title: '', intro: '', seoTitle: '', seoDescription: '', packageIds: [] };
}

export function moveSegment(segments: readonly SiteSegmentSetting[], index: number, direction: -1 | 1): SiteSegmentSetting[] {
  const target = index + direction;
  const next = [...segments];
  if (target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target] as SiteSegmentSetting, next[index] as SiteSegmentSetting];
  return next;
}

// Errors by `segments.<n>.<field>`; the same keys the server answers with.
export function validateSegments(segments: readonly SiteSegmentSetting[]): Record<string, string> {
  const errors: Record<string, string> = {};
  const seen = new Map<string, number>();
  segments.forEach((segment, index) => {
    const problem = slugProblem(segment.slug);
    if (problem !== undefined) errors[`segments.${index}.slug`] = problem;
    else if (seen.has(segment.slug)) errors[`segments.${index}.slug`] = 'Este endereço já está em uso por outro segmento.';
    seen.set(segment.slug, index);
    if (segment.title.trim() === '') errors[`segments.${index}.title`] = 'Informe o título do segmento.';
    if (segment.packageIds.length > MAXIMUM_SEGMENT_PACKAGES) errors[`segments.${index}.packageIds`] = `Escolha no máximo ${MAXIMUM_SEGMENT_PACKAGES} pacotes.`;
  });
  return errors;
}

// 400 body of the server: `details.field` (reference checks) or a list of `{path, message}` (schema). Anything else has no field.
export function segmentErrorsFromDetails(details: unknown): Record<string, string> {
  const errors: Record<string, string> = {};
  if (Array.isArray(details)) {
    for (const issue of details) {
      const { path, message } = issue as { path?: unknown; message?: unknown };
      if (typeof path === 'string' && typeof message === 'string' && /^segments\.\d+\./.test(path)) errors[path] = message;
    }
  }
  return errors;
}

export function segmentFieldFromDetails(details: unknown, message: string): Record<string, string> {
  if (typeof details === 'object' && details !== null && !Array.isArray(details)) {
    const { field } = details as { field?: unknown };
    if (typeof field === 'string' && /^segments\.\d+\./.test(field)) return { [field]: message };
  }
  return segmentErrorsFromDetails(details);
}

export type SeoHint = { readonly tone: 'empty' | 'short' | 'good' | 'long'; readonly text: string };

// Plain-language tip for the title and description search engines show.
export function seoHint(kind: 'title' | 'description', length: number): SeoHint {
  const [low, high, noun] = kind === 'title' ? [30, 60, 'título'] : [90, 155, 'descrição'];
  if (length === 0) return { tone: 'empty', text: `Vazio: o site usa o título do segmento. Escreva um ${noun} próprio para aparecer melhor no Google.` };
  if (length < low) return { tone: 'short', text: `Curto: aproveite mais espaço para dizer o que a pessoa vai encontrar (ideal entre ${low} e ${high} letras).` };
  if (length > high) return { tone: 'long', text: `Longo: o Google pode cortar o final (ideal até ${high} letras).` };
  return { tone: 'good', text: 'Bom tamanho para aparecer inteiro no Google.' };
}
