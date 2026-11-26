// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

export type UrlFilters<TKey extends string> = {
  readonly values: Readonly<Record<TKey, string>>;
  readonly update: (patch: Partial<Record<TKey, string>>) => void;
};

// List filters kept in the query string (survive reload, shareable); an empty value removes its key.
export function useUrlFilters<TKey extends string>(keys: readonly TKey[]): UrlFilters<TKey> {
  const [searchParams, setSearchParams] = useSearchParams();
  const values = Object.fromEntries(keys.map((key) => [key, searchParams.get(key) ?? ''])) as Record<TKey, string>;
  const update = useCallback((patch: Partial<Record<TKey, string>>): void => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(patch) as [string, string | undefined][]) {
        if (value === undefined || value === '') next.delete(key);
        else next.set(key, value);
      }
      return next;
    }, { replace: true });
  }, [setSearchParams]);
  return { values, update };
}
