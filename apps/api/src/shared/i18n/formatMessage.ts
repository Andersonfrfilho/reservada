// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// A small ICU MessageFormat subset: `{name}`, `{count, plural, =0 {…} one {# noite} other {# noites}}` and `{kind, select, a {…} other {…}}`.
export type MessageParams = Readonly<Record<string, string | number | undefined>>;

type FormatMessageParams = { readonly template: string; readonly locale: string; readonly params?: MessageParams };

function findClosingBrace(text: string, openIndex: number): number {
  let depth = 0;
  for (let index = openIndex; index < text.length; index += 1) {
    if (text[index] === '{') depth += 1;
    if (text[index] === '}') depth -= 1;
    if (depth === 0) return index;
  }
  return -1;
}

function parseBranches(text: string): Map<string, string> {
  const branches = new Map<string, string>();
  let index = 0;
  while (index < text.length) {
    const open = text.indexOf('{', index);
    if (open === -1) break;
    const selector = text.slice(index, open).trim();
    const close = findClosingBrace(text, open);
    if (close === -1) break;
    branches.set(selector, text.slice(open + 1, close));
    index = close + 1;
  }
  return branches;
}

function formatNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(value);
}

function pickPluralBranch(branches: Map<string, string>, value: number, locale: string): string {
  return branches.get(`=${value}`) ?? branches.get(new Intl.PluralRules(locale).select(value)) ?? branches.get('other') ?? '';
}

function formatArgument(body: string, { locale, params }: Omit<FormatMessageParams, 'template'>): string {
  const [rawName = '', rawType, ...rest] = body.split(',');
  const name = rawName.trim();
  const value = params?.[name];
  const type = rawType?.trim();
  if (type === undefined) return value === undefined ? `{${name}}` : typeof value === 'number' ? formatNumber(value, locale) : value;
  const branches = parseBranches(rest.join(','));
  if (type === 'plural') {
    const count = Number(value ?? 0);
    const branch = pickPluralBranch(branches, count, locale);
    return formatMessage({ template: branch.replaceAll('#', formatNumber(count, locale)), locale, ...(params ? { params } : {}) });
  }
  if (type === 'select') {
    const branch = branches.get(String(value ?? '')) ?? branches.get('other') ?? '';
    return formatMessage({ template: branch, locale, ...(params ? { params } : {}) });
  }
  return value === undefined ? '' : String(value);
}

export function formatMessage({ template, locale, params }: FormatMessageParams): string {
  if (!template.includes('{')) return template;
  let output = '';
  let index = 0;
  while (index < template.length) {
    const open = template.indexOf('{', index);
    if (open === -1) { output += template.slice(index); break; }
    output += template.slice(index, open);
    const close = findClosingBrace(template, open);
    if (close === -1) { output += template.slice(open); break; }
    output += formatArgument(template.slice(open + 1, close), { locale, ...(params ? { params } : {}) });
    index = close + 1;
  }
  return output;
}
