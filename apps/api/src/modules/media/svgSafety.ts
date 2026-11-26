// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

// An uploaded SVG is accepted only if every byte fits a closed allowlist; anything else is refused, never "cleaned".
// Defense in depth: the media route also serves SVG under a sandboxing CSP, and the apps only show it through <img>.
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink';
const MAXIMUM_DEPTH = 32;
const MAXIMUM_ELEMENTS = 5_000;
// A logo or favicon is a few shapes; the generic ceiling above is for any other SVG use.
export const MAXIMUM_BRAND_ELEMENTS = 500;
const MAXIMUM_USE_ELEMENTS = 20;

const TEXT_ELEMENTS = new Set(['title', 'desc', 'text', 'tspan']);
const ALLOWED_ELEMENTS = new Set([
  'svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'defs', 'linearGradient', 'radialGradient',
  'stop', 'clipPath', 'mask', 'symbol', 'use', ...TEXT_ELEMENTS,
]);
const ALLOWED_ATTRIBUTES = new Set([
  'id', 'class', 'd', 'fill', 'fill-opacity', 'fill-rule', 'clip-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin',
  'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-opacity', 'opacity', 'transform', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
  'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'points', 'viewBox', 'preserveAspectRatio', 'offset', 'stop-color', 'stop-opacity',
  'gradientUnits', 'gradientTransform', 'spreadMethod', 'fx', 'fy', 'clip-path', 'mask', 'clipPathUnits', 'maskUnits', 'version', 'style',
  'font-family', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline', 'dx', 'dy', 'role', 'aria-label', 'aria-hidden', 'focusable',
  'xmlns', 'xmlns:xlink', 'xml:space', 'href', 'xlink:href',
]);

const XML_DECLARATION = /^<\?xml version="1\.0"( encoding="UTF-8")?( standalone="(yes|no)")?\?>/;
const WHITESPACE = '[ \\t\\r\\n]';
const ATTRIBUTE = `${WHITESPACE}+([A-Za-z][A-Za-z0-9:-]*)${WHITESPACE}*=${WHITESPACE}*(?:"([^"<>]*)"|'([^'<>]*)')`;
const TAG = new RegExp(`<(/?)([A-Za-z][A-Za-z0-9]*)((?:${ATTRIBUTE})*)${WHITESPACE}*(/?)>`, 'y');
const ATTRIBUTE_GLOBAL = new RegExp(ATTRIBUTE, 'g');
const FORBIDDEN_CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/;
const FORBIDDEN_VALUE_FRAGMENTS = /javascript:|data:|vbscript:|expression\(|@import|-moz-binding|behavior|src\(|image\(|image-set\(|\/\*/i;
const URL_FUNCTION = /url\(/gi;
const LOCAL_URL_FUNCTION = /url\([ \t\r\n]*['"]?#/gi;
const FRAGMENT_REFERENCE = /^#[A-Za-z_][\w.-]*$/;
const ALLOWED_ENTITY = /^(amp|lt|gt|quot|apos);/;

type Tag = { readonly isClosing: boolean; readonly name: string; readonly attributes: string; readonly isSelfClosing: boolean; readonly length: number };

function isValueSafe(value: string): boolean {
  if (/[\\&]/.test(value) || FORBIDDEN_VALUE_FRAGMENTS.test(value)) return false;
  return (value.match(URL_FUNCTION)?.length ?? 0) === (value.match(LOCAL_URL_FUNCTION)?.length ?? 0);
}

function areAttributesSafe(params: { readonly element: string; readonly source: string }): boolean {
  const seen = new Set<string>();
  for (const match of params.source.matchAll(ATTRIBUTE_GLOBAL)) {
    const name = match[1] ?? '';
    const value = match[2] ?? match[3] ?? '';
    if (seen.has(name) || !ALLOWED_ATTRIBUTES.has(name) || !isValueSafe(value)) return false;
    seen.add(name);
    if (name === 'xmlns' && value !== SVG_NAMESPACE) return false;
    if (name === 'xmlns:xlink' && value !== XLINK_NAMESPACE) return false;
    if ((name === 'xmlns' || name === 'xmlns:xlink') && params.element !== 'svg') return false;
    if ((name === 'href' || name === 'xlink:href') && !FRAGMENT_REFERENCE.test(value)) return false;
  }
  return true;
}

function isTextSafe(params: { readonly text: string; readonly allowsText: boolean }): boolean {
  if (params.text.trim() === '') return true;
  if (!params.allowsText || params.text.includes('>')) return false;
  return params.text.split('&').slice(1).every((rest) => ALLOWED_ENTITY.test(rest));
}

function readTag(params: { readonly source: string; readonly position: number }): Tag | undefined {
  TAG.lastIndex = params.position;
  const match = TAG.exec(params.source);
  if (!match) return undefined;
  return { isClosing: match[1] === '/', name: match[2] ?? '', attributes: match[3] ?? '', isSelfClosing: match[match.length - 1] === '/', length: match[0].length };
}

function stripComments(source: string): string | undefined {
  let result = '';
  let position = 0;
  for (let start = source.indexOf('<!--'); start !== -1; start = source.indexOf('<!--', position)) {
    const end = source.indexOf('-->', start + 4);
    if (end === -1) return undefined;
    result += source.slice(position, start);
    position = end + 3;
  }
  return result + source.slice(position);
}

function decodeSvg(bytes: Uint8Array): string | undefined {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return undefined;
  }
  if (FORBIDDEN_CONTROL_CHARACTERS.test(text) || text.startsWith('﻿')) return undefined;
  const withoutDeclaration = text.replace(XML_DECLARATION, '');
  return stripComments(withoutDeclaration)?.trim();
}

// Returns the validated document without comments and XML declaration (what is stored), or undefined when refused.
export function sanitizeSvg(bytes: Uint8Array, options: { readonly maximumElements?: number } = {}): Uint8Array | undefined {
  const source = decodeSvg(bytes);
  if (source === undefined || !source.startsWith('<svg') || !isSvgDocumentSafe({ source, maximumElements: options.maximumElements ?? MAXIMUM_ELEMENTS })) return undefined;
  return new TextEncoder().encode(source);
}

// `<use>` is the only element that can multiply content: capped, and never pointing at an element that itself holds a `<use>`.
class UseTracker {
  private count = 0;
  private readonly references: string[] = [];
  private readonly idsHoldingUse = new Set<string>();

  noteUse(params: { readonly attributes: string; readonly openIds: readonly (string | undefined)[] }): boolean {
    this.count += 1;
    if (this.count > MAXIMUM_USE_ELEMENTS) return false;
    const reference = attributeValue({ source: params.attributes, name: 'href' }) ?? attributeValue({ source: params.attributes, name: 'xlink:href' });
    if (reference) this.references.push(reference.slice(1));
    for (const id of [...params.openIds, attributeValue({ source: params.attributes, name: 'id' })]) if (id) this.idsHoldingUse.add(id);
    return true;
  }

  hasNestedReference(): boolean {
    return this.references.some((id) => this.idsHoldingUse.has(id));
  }
}

function attributeValue(params: { readonly source: string; readonly name: string }): string | undefined {
  for (const match of params.source.matchAll(ATTRIBUTE_GLOBAL)) if (match[1] === params.name) return match[2] ?? match[3] ?? '';
  return undefined;
}

function isSvgDocumentSafe(params: { readonly source: string; readonly maximumElements: number }): boolean {
  const { source, maximumElements } = params;
  const stack: string[] = [];
  const openIds: (string | undefined)[] = [];
  const uses = new UseTracker();
  let position = 0;
  let elementCount = 0;
  let hasRoot = false;
  while (position < source.length) {
    const next = source.indexOf('<', position);
    const text = source.slice(position, next === -1 ? source.length : next);
    if (!isTextSafe({ text, allowsText: TEXT_ELEMENTS.has(stack.at(-1) ?? '') })) return false;
    if (next === -1) break;
    const tag = readTag({ source, position: next });
    if (!tag || !ALLOWED_ELEMENTS.has(tag.name)) return false;
    position = next + tag.length;
    if (tag.isClosing) {
      if (tag.attributes !== '' || stack.pop() !== tag.name) return false;
      openIds.pop();
      continue;
    }
    if (hasRoot && stack.length === 0) return false;
    if (!hasRoot && tag.name !== 'svg') return false;
    elementCount += 1;
    if (elementCount > maximumElements || !areAttributesSafe({ element: tag.name, source: tag.attributes })) return false;
    if (!hasRoot && !tag.attributes.includes(`xmlns="${SVG_NAMESPACE}"`)) return false;
    if (tag.name === 'use' && !uses.noteUse({ attributes: tag.attributes, openIds })) return false;
    hasRoot = true;
    if (tag.isSelfClosing) continue;
    stack.push(tag.name);
    openIds.push(attributeValue({ source: tag.attributes, name: 'id' }));
    if (stack.length > MAXIMUM_DEPTH) return false;
  }
  return hasRoot && stack.length === 0 && !uses.hasNestedReference();
}
