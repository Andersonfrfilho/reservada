// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Which company texts the site shows in other languages. Single source for the API (resolving ?lang=), the panel editor and the
// tenant pack validation. Paths are dotted over the entity's PUBLIC object; `*` walks a list. Only text can be translated: a
// translation applies only where the Portuguese value is a non-empty string (or a list of strings, for `list` fields).
export const TRANSLATABLE_ENTITY_TYPES = ['site', 'package', 'menu_item', 'menu_section', 'addon', 'faq', 'season', 'segment'] as const;
export type TranslatableEntityType = (typeof TRANSLATABLE_ENTITY_TYPES)[number];

export type TranslatableFieldKind = 'text' | 'longText' | 'markdown' | 'list';
export type TranslatableFieldSpec = { readonly path: string; readonly label: string; readonly kind: TranslatableFieldKind };
export type TranslatedFields = Readonly<Record<string, string | readonly string[]>>;

const text = (path: string, label: string): TranslatableFieldSpec => ({ path, label, kind: 'text' });
const longText = (path: string, label: string): TranslatableFieldSpec => ({ path, label, kind: 'longText' });
const markdown = (path: string, label: string): TranslatableFieldSpec => ({ path, label, kind: 'markdown' });
const list = (path: string, label: string): TranslatableFieldSpec => ({ path, label, kind: 'list' });

export const TRANSLATABLE_FIELDS: Readonly<Record<TranslatableEntityType, readonly TranslatableFieldSpec[]>> = {
  site: [
    text('tagline', 'Slogan'), text('cityLabel', 'Cidade'), text('regionLabel', 'Região'),
    text('lodging.title', 'Título da hospedagem'), text('news.title', 'Nome da seção de novidades'), text('gallery.title', 'Título da galeria'),
    text('heroHighlights.*.label', 'Destaque do topo'),
    text('values.*.title', 'Valor: título'), longText('values.*.text', 'Valor: texto'),
    text('stay.checkIn', 'Check-in'), text('stay.checkOut', 'Check-out'), text('stay.breakfast', 'Café da manhã'), longText('stay.notice', 'Destaque acima das datas'),
    text('restaurant.title', 'Restaurante: título'), text('restaurant.headline', 'Restaurante: chamada'), longText('restaurant.summary', 'Restaurante: resumo'),
    list('restaurant.hours', 'Restaurante: horários'), list('restaurant.highlights', 'Restaurante: destaques'), list('restaurant.amenities', 'Restaurante: comodidades'),
    text('eventSpace.eyebrow', 'Eventos: sobretítulo'), text('eventSpace.title', 'Eventos: título'), longText('eventSpace.subtitle', 'Eventos: subtítulo'),
    text('eventSpace.hours', 'Eventos: horário'), text('eventSpace.spaces.*.name', 'Espaço: nome'), longText('eventSpace.spaces.*.description', 'Espaço: descrição'),
    text('eventSpace.highlights.*.label', 'Eventos: destaque'), text('eventSpace.ctaLabel', 'Eventos: botão'), longText('eventSpace.ctaHelp', 'Eventos: ajuda do botão'),
    text('eventSpace.packagesTitle', 'Eventos: título dos pacotes'),
    text('about.title', 'Nossa história: título'), longText('about.summary', 'Nossa história: resumo'), markdown('about.body', 'Nossa história: texto'),
    text('menuNotice.title', 'Aviso do cardápio: título'), longText('menuNotice.message', 'Aviso do cardápio: texto'), text('menuNotice.buttonLabel', 'Aviso do cardápio: botão'),
    text('announcement.title', 'Aviso do site: título'), longText('announcement.message', 'Aviso do site: texto'), text('announcement.discountText', 'Aviso do site: desconto'),
    longText('announcement.conditions', 'Aviso do site: condições'), text('announcement.buttonLabel', 'Aviso do site: botão'),
    text('tableBooking.slots.*.label', 'Reserva de mesa: período'),
    markdown('legalPages.privacy.body', 'Política de Privacidade (texto próprio)'), markdown('legalPages.terms.body', 'Termos de Uso (texto próprio)'),
    markdown('legalPages.deletion.body', 'Exclusão de dados (texto próprio)'),
  ],
  package: [
    text('name', 'Nome'), longText('description', 'Descrição'), text('capacity', 'Capacidade'), text('priceNote', 'Observação do preço'),
    longText('includes', 'O que inclui'), longText('notes', 'Observações'), text('amenities', 'Comodidades (lista curta)'),
    text('details.content.tagLabel', 'Etiqueta do cartão'),
    text('details.content.amenities.*.label', 'Comodidade'), text('details.content.highlights.*.label', 'Destaque do cartão'),
    text('details.content.inclusions.*', 'Incluso'),
    text('details.content.notes.*.title', 'Nota: título'), longText('details.content.notes.*.text', 'Nota: texto'),
    text('details.pricing.weekdayPrices.*.label', 'Preço por dia: rótulo'), text('details.pricing.profiles.*.label', 'Opção de preço: rótulo'),
  ],
  menu_item: [text('name', 'Nome'), longText('description', 'Descrição'), text('accompaniments', 'Acompanhamentos')],
  menu_section: [text('name', 'Nome da seção')],
  addon: [text('name', 'Nome'), longText('description', 'Descrição'), text('priceNote', 'Observação do preço')],
  faq: [text('question', 'Pergunta'), longText('answer', 'Resposta')],
  // Keyed by the segment's own id (never its position in the list), so turning one off, reordering or removing never moves a translation to another segment.
  segment: [text('title', 'Título'), longText('intro', 'Introdução'), text('seoTitle', 'Título para buscadores'), longText('seoDescription', 'Descrição para buscadores')],
  season: [longText('notice', 'Aviso da temporada'), text('campaignLine', 'Chamada da campanha')],
};

export function isTranslatableEntityType(value: unknown): value is TranslatableEntityType {
  return typeof value === 'string' && (TRANSLATABLE_ENTITY_TYPES as readonly string[]).includes(value);
}

export type ConcreteField = TranslatableFieldSpec & { readonly source: string | readonly string[] };

function readChild(value: unknown, segment: string): unknown {
  if (Array.isArray(value)) return value[Number(segment)];
  if (value !== null && typeof value === 'object') return (value as Record<string, unknown>)[segment];
  return undefined;
}

function expandPath(value: unknown, segments: readonly string[], prefix: string): { readonly path: string; readonly value: unknown }[] {
  const [segment, ...rest] = segments;
  if (segment === undefined) return [{ path: prefix, value }];
  const join = (key: string): string => (prefix === '' ? key : `${prefix}.${key}`);
  if (segment === '*') {
    if (!Array.isArray(value)) return [];
    return value.flatMap((item, index) => expandPath(item, rest, join(String(index))));
  }
  return expandPath(readChild(value, segment), rest, join(segment));
}

function isTextList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string');
}

type ListFieldsParams = { readonly entityType: TranslatableEntityType; readonly source: unknown };

// The entity's translatable fields with their Portuguese values (empty ones left out): what the editor shows and counts.
export function listTranslatableFields({ entityType, source }: ListFieldsParams): ConcreteField[] {
  return TRANSLATABLE_FIELDS[entityType].flatMap((spec) => expandPath(source, spec.path.split('.'), '').flatMap(({ path, value }): ConcreteField[] => {
    if (spec.kind === 'list') return isTextList(value) ? [{ ...spec, path, source: value }] : [];
    return typeof value === 'string' && value.trim() !== '' ? [{ ...spec, path, source: value }] : [];
  }));
}

function isCompatible(original: unknown, translated: string | readonly string[]): boolean {
  if (typeof translated === 'string') return typeof original === 'string' && original.trim() !== '' && translated.trim() !== '';
  return isTextList(original) && translated.some((item) => item.trim() !== '');
}

function setAt(target: unknown, segments: readonly string[], value: string | readonly string[]): void {
  const parentSegments = segments.slice(0, -1);
  const last = segments[segments.length - 1];
  let node = target;
  for (const segment of parentSegments) node = readChild(node, segment);
  if (last === undefined || node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) node[Number(last)] = value;
  else (node as Record<string, unknown>)[last] = value;
}

type ApplyTranslationParams<TEntity> = { readonly entityType: TranslatableEntityType; readonly entity: TEntity; readonly fields: TranslatedFields | undefined };

// A copy of the public entity with the translated texts in place; every field without a translation keeps its Portuguese.
export function applyTranslation<TEntity>({ entityType, entity, fields }: ApplyTranslationParams<TEntity>): TEntity {
  if (fields === undefined || Object.keys(fields).length === 0) return entity;
  const copy = structuredClone(entity);
  for (const field of listTranslatableFields({ entityType, source: entity })) {
    const translated = fields[field.path];
    if (translated === undefined || !isCompatible(field.source, translated)) continue;
    setAt(copy, field.path.split('.'), typeof translated === 'string' ? translated : translated.filter((item) => item.trim() !== ''));
  }
  return copy;
}

type SanitizeParams = { readonly entityType: TranslatableEntityType; readonly fields: Readonly<Record<string, unknown>> };

// Keeps only paths the catalog knows (`*` matches a list index) with text values: what the API stores.
export function sanitizeTranslatedFields({ entityType, fields }: SanitizeParams): Record<string, string | string[]> {
  const patterns = TRANSLATABLE_FIELDS[entityType].map((spec) => ({ spec, pattern: new RegExp(`^${spec.path.replaceAll('.', '\\.').replaceAll('*', '\\d{1,3}')}$`) }));
  const result: Record<string, string | string[]> = {};
  for (const [path, value] of Object.entries(fields)) {
    const match = patterns.find((candidate) => candidate.pattern.test(path));
    if (match === undefined) continue;
    if (match.spec.kind === 'list' && Array.isArray(value)) {
      const items = value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter((item) => item !== '');
      if (items.length > 0) result[path] = items;
    } else if (typeof value === 'string' && value.trim() !== '') {
      result[path] = value.trim();
    }
  }
  return result;
}
