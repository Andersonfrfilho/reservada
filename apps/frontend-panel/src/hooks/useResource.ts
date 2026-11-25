// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useRef, useState } from 'react';

import { errorMessage } from '@/api/http';

export type Resource<TData> = {
  data: TData | undefined;
  error: string | undefined;
  isLoading: boolean;
  reload: () => void;
  setData: (next: TData) => void;
};

export function useResource<TData>(loader: () => Promise<TData>, dependencies: readonly unknown[]): Resource<TData> {
  const [data, setData] = useState<TData | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);
  const [reloadCounter, setReloadCounter] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    let isCurrent = true;
    setIsLoading(true);
    loaderRef.current()
      .then((result) => {
        if (!isCurrent) return;
        setData(result);
        setError(undefined);
      })
      .catch((caught: unknown) => {
        if (isCurrent) setError(errorMessage(caught));
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false);
      });
    return () => {
      isCurrent = false;
    };
  }, [...dependencies, reloadCounter]);

  const reload = useCallback(() => setReloadCounter((value) => value + 1), []);
  return { data, error, isLoading, reload, setData };
}
