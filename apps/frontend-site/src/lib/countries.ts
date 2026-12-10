// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SelectOption } from '../showcase/components/SelectMenu';

export const DEFAULT_COUNTRY = 'BR';

// Region names come from the browser (`Intl.DisplayNames`), so the 4 site languages need no list of ours; the codes come from the flag set (one drawing per code).
export function countryNameOf(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

// Alphabetical in the visitor's language with the default country first; a code the browser cannot name (it answers with the code itself) is left out.
export function buildCountryOptions(codes: readonly string[], locale: string, renderFlag: (code: string) => SelectOption['lead']): readonly SelectOption[] {
  const collator = new Intl.Collator(locale);
  const named = codes.map((code) => ({ id: code, label: countryNameOf(code, locale) })).filter((entry) => entry.label !== entry.id);
  named.sort((first, second) => (first.id === DEFAULT_COUNTRY ? -1 : second.id === DEFAULT_COUNTRY ? 1 : collator.compare(first.label, second.label)));
  return named.map((entry) => ({ ...entry, lead: renderFlag(entry.id) }));
}
