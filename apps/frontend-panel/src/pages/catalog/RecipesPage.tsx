// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatBasisPoints, formatCents, RecipeEditor } from '@adatechnology/recipes-ui';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { CatalogTabs } from '@/pages/catalog/CatalogTabs';
import { fetchDishCosts, type DishCost } from '@/recipes/recipesApi';
import { PanelRecipesProvider } from '@/recipes/PanelRecipesProvider';
import { useDishes, type Dish } from '@/recipes/useDishes';
import { Chip } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';
import { Modal } from '@/ui/Modal';
import { PageHeader } from '@/ui/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';

const LOCALE = 'pt-BR';

function money(cents: number): string {
  return formatCents({ cents, locale: LOCALE, currency: 'BRL' });
}

function DishRow({ dish, cost, onOpen }: { readonly dish: Dish; readonly cost: DishCost | undefined; readonly onOpen: () => void }): ReactNode {
  return (
    <li className="recipes-dish-row">
      <div>
        <strong>{dish.name}</strong>
        <span className="recipes-dish-meta">
          {dish.priceCents === undefined ? 'Sem preço' : `Preço ${money(dish.priceCents)}`}
          {cost ? <> · Custo por porção {money(cost.costPerPortionCents)}{cost.marginBasisPoints === null ? '' : ` · Margem ${formatBasisPoints({ basisPoints: cost.marginBasisPoints, locale: LOCALE })}`}</> : null}
        </span>
      </div>
      <div className="page-actions">
        <Chip tone={cost ? 'green' : 'gray'}>{cost ? 'Com ficha' : 'Sem ficha'}</Chip>
        <button type="button" className="btn btn-secondary btn-small" onClick={onOpen}><Icon name="edit" />{cost ? 'Editar ficha' : 'Criar ficha'}</button>
      </div>
    </li>
  );
}

// The recipe of each dish (cost per portion and margin over the menu price). The editor opens on the dish, with its price for the margin.
export function RecipesPage(): ReactNode {
  const { dishes, isLoading, error } = useDishes();
  const [costs, setCosts] = useState<readonly DishCost[]>([]);
  const [open, setOpen] = useState<Dish>();
  const loadCosts = useCallback((): void => {
    fetchDishCosts(dishes.map((dish) => ({ productId: dish.id, salePriceCents: dish.priceCents }))).then(setCosts).catch(() => setCosts([]));
  }, [dishes]);
  useEffect(loadCosts, [loadCosts]);

  return (
    <>
      <PageHeader title="Fichas técnicas" subtitle="Receitas, custo por porção e margem dos pratos e acompanhamentos."
        actions={<Link to="/estoque" className="btn btn-secondary">Vincular insumos no estoque</Link>} />
      <CatalogTabs />
      <PanelRecipesProvider>
        {isLoading ? <LoadingState /> : null}
        {error ? <ErrorState message={error} onRetry={() => window.location.reload()} /> : null}
        {!isLoading && !error && dishes.length === 0 ? <EmptyState title="Nenhum prato no cardápio" hint="Cadastre os pratos em Cardápio e pacotes." /> : null}
        {dishes.length > 0 ? (
          <ul className="recipes-dishes" aria-label="Pratos do cardápio">
            {dishes.map((dish) => <DishRow key={dish.id} dish={dish} cost={costs.find((item) => item.productId === dish.id)} onOpen={() => setOpen(dish)} />)}
          </ul>
        ) : null}
        {open ? (
          <Modal title={`Ficha técnica — ${open.name}`} onClose={() => setOpen(undefined)} isWide>
            <RecipeEditor productId={open.id} productName={open.name} {...(open.priceCents === undefined ? {} : { salePriceCents: open.priceCents })} onSaved={loadCosts} />
          </Modal>
        ) : null}
      </PanelRecipesProvider>
    </>
  );
}
