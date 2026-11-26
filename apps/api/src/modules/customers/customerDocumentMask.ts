// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ModuleRoute } from '@adatechnology/module-http';

const MASK_CHARACTER = '•';
const VISIBLE_DIGITS = 2;

export function maskDocumentValue(value: string): string {
  const characters = [...value];
  let digitsToKeep = VISIBLE_DIGITS;
  for (let index = characters.length - 1; index >= 0; index -= 1) {
    if (!/\d/.test(characters[index] ?? '')) continue;
    if (digitsToKeep > 0) digitsToKeep -= 1;
    else characters[index] = MASK_CHARACTER;
  }
  return characters.join('');
}

type JsonResult = { kind: 'json'; status: number; body: { data?: { documents?: { value: string }[] } } };

// The ficha never sends a document in clear to the panel: only the last digits stay readable.
export function maskCustomerDocuments(handler: ModuleRoute['handler']): ModuleRoute['handler'] {
  return async (context) => {
    const result = await handler(context);
    const body = (result as JsonResult).body;
    for (const document of body?.data?.documents ?? []) document.value = maskDocumentValue(document.value);
    return result;
  };
}
