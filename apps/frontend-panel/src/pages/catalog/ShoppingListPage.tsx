// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ShoppingListWorkspace, type PlannedItemsSource } from '@adatechnology/recipes-ui';
import { useMemo, useState, type ReactNode } from 'react';

import { request } from '@/api/http';
import { CatalogTabs } from '@/pages/catalog/CatalogTabs';
import { PanelRecipesProvider } from '@/recipes/PanelRecipesProvider';
import { useDishes } from '@/recipes/useDishes';
import { PageHeader } from '@/ui/PageHeader';
import { addDays, today, toIso } from '@/ui/dateRange/dateHelpers';
import { PeriodFilter, type Period } from '@/ui/dateRange/PeriodFilter';
import { ErrorState, LoadingState } from '@/ui/StateViews';

const DEFAULT_WINDOW_DAYS = 7;

type PlannedItem = { readonly productId: string; readonly quantity: string };

function loadPlanned(params: { readonly source: 'orders' | 'tables'; readonly period: Period }): Promise<readonly PlannedItem[]> {
  return request<readonly PlannedItem[]>('/recipes-planning/planned-items', { query: { source: params.source, from: params.period.from, to: params.period.to } });
}

// What to buy for a period: the dishes already asked for in advance orders and in table bookings, turned into ingredients by the recipes.
export function ShoppingListPage(): ReactNode {
  const { dishes, isLoading, error } = useDishes();
  const [period, setPeriod] = useState<Period>(() => ({ from: toIso(today()), to: toIso(addDays(today(), DEFAULT_WINDOW_DAYS)) }));
  const sources = useMemo<readonly PlannedItemsSource[]>(() => [
    { id: 'orders', label: 'Pedidos antecipados do período', load: () => loadPlanned({ source: 'orders', period }) },
    { id: 'tables', label: 'Reservas de mesa com pratos do período', load: () => loadPlanned({ source: 'tables', period }) },
  ], [period]);

  return (
    <>
      <PageHeader title="Lista de compras" subtitle="O que comprar para os pratos já pedidos. Escolha o período e a origem das quantidades, ou digite as suas." />
      <CatalogTabs />
      <div className="filter-bar"><PeriodFilter id="shopping-period" label="Período" period={period} onChange={setPeriod} /></div>
      {isLoading ? <LoadingState /> : null}
      {error ? <ErrorState message={error} onRetry={() => window.location.reload()} /> : null}
      {!isLoading && !error ? (
        <PanelRecipesProvider><ShoppingListWorkspace products={dishes.map((dish) => ({ id: dish.id, name: dish.name }))} plannedItemsSources={sources} /></PanelRecipesProvider>
      ) : null}
    </>
  );
}
