// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { productsApi } from '@/catalog/productsApi';

const MENU_CATALOG_NAME = 'Cardápio';
const PAGE_SIZE = 100;

export type Dish = { readonly id: string; readonly name: string; readonly priceCents: number | undefined };

type DishesState = { readonly dishes: readonly Dish[]; readonly isLoading: boolean; readonly error: string | undefined };

// The dishes are the products of the "Cardápio" catalog: the recipe of a dish hangs from its product id.
export function useDishes(): DishesState {
  const [state, setState] = useState<DishesState>({ dishes: [], isLoading: true, error: undefined });
  useEffect(() => {
    let isActive = true;
    async function load(): Promise<void> {
      const catalogs = await productsApi.listCatalogs({});
      const menu = catalogs.data.find((catalog) => catalog.name === MENU_CATALOG_NAME);
      if (!menu) return void (isActive && setState({ dishes: [], isLoading: false, error: undefined }));
      const first = await productsApi.listProducts({ catalogId: menu.id, page: 1, pageSize: PAGE_SIZE });
      const pages = Array.from({ length: Math.max(first.totalPages - 1, 0) }, (_, index) => index + 2);
      const rest = await Promise.all(pages.map((page) => productsApi.listProducts({ catalogId: menu.id, page, pageSize: PAGE_SIZE })));
      const dishes = [first, ...rest].flatMap((page) => page.data).map((product): Dish => ({ id: product.id, name: product.name, priceCents: product.priceInCents ?? undefined }))
        .sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'));
      if (isActive) setState({ dishes, isLoading: false, error: undefined });
    }
    load().catch((caught: unknown) => { if (isActive) setState({ dishes: [], isLoading: false, error: caught instanceof Error ? caught.message : 'Não foi possível carregar os pratos' }); });
    return () => { isActive = false; };
  }, []);
  return state;
}
