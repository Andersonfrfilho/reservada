// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { IngredientsWorkspace } from '@adatechnology/recipes-ui';
import type { ReactNode } from 'react';

import { CatalogTabs } from '@/pages/catalog/CatalogTabs';
import { PanelRecipesProvider } from '@/recipes/PanelRecipesProvider';
import { PageHeader } from '@/ui/PageHeader';

// What the kitchen buys: each ingredient with its cost per unit, the base of every dish's cost.
export function IngredientsPage(): ReactNode {
  return (
    <>
      <PageHeader title="Insumos" subtitle="O que a cozinha compra, com o custo de cada unidade. As fichas técnicas dos pratos usam estes custos." />
      <CatalogTabs />
      <PanelRecipesProvider><IngredientsWorkspace /></PanelRecipesProvider>
    </>
  );
}
