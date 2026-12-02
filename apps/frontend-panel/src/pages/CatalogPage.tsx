// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  PRODUCT_OPTIONAL_FIELD, PRODUCTS_LIST_QUERY_KEYS, PRODUCTS_WORKSPACE_AREA, ProductsProvider, ProductsWorkspace, parseProductsListQuery, serializeProductsListQuery,
  type ProductsApi, type ProductsConfig, type ProductsListQuery, type ProductsListingOptions, type ProductsWorkspaceArea, type Section,
} from '@adatechnology/products-ui';

import { listSections, productsApi } from '@/catalog/productsApi';
import { CatalogTabs } from '@/pages/catalog/CatalogTabs';
import { useUrlFilters } from '@/hooks/useUrlFilters';
import { FilterField } from '@/ui/FilterBar';
import { Icon } from '@/ui/Icon';
import { MultiSelectMenu } from '@/ui/MultiSelectMenu';
import { PageHeader } from '@/ui/PageHeader';
import { SelectMenu } from '@/ui/SelectMenu';
import { useToast } from '@/ui/Toast';

// Menu (sections = categories, serving schedule, photo) and packages (price on request, capacity/includes in the
// attributes, section = lodging/event) share the products screen of `@adatechnology/products-ui`.
const PRODUCTS_CONFIG: Partial<ProductsConfig> = {
  currency: 'BRL',
  locale: 'pt-BR',
  fields: [
    PRODUCT_OPTIONAL_FIELD.SECTION, PRODUCT_OPTIONAL_FIELD.PRICE_ON_REQUEST, PRODUCT_OPTIONAL_FIELD.AVAILABILITY_SCHEDULE,
    PRODUCT_OPTIONAL_FIELD.ORDER_ELIGIBILITY, PRODUCT_OPTIONAL_FIELD.ATTRIBUTES, PRODUCT_OPTIONAL_FIELD.SORT_ORDER,
  ],
  priceOnRequestLabel: 'Valor sob consulta',
};

type Toaster = ReturnType<typeof useToast>;

// The list's own selects are the panel's (no native <select>); the filters sit in the same labelled fields as the other lists.
const LISTING_SELECTS: Pick<ProductsListingOptions, 'renderSelect' | 'renderMultiSelect' | 'renderSearch'> = {
  renderSelect: (props) => <SelectMenu {...props} />,
  renderMultiSelect: (props) => <FilterField id={props.id} label={props.label}><MultiSelectMenu {...props} /></FilterField>,
  renderSearch: (props) => (
    <div className="field filter-search">
      <label htmlFor={props.id}>{props.label}</label>
      <div className="search-input">
        <Icon name="search" />
        <input id={props.id} type="search" placeholder={props.placeholder} value={props.value} autoComplete="off" onChange={(event) => props.onChange(event.target.value)} />
      </div>
    </div>
  ),
};

// The SDK screen closes the drawer on success and stays silent on failure: the toast is the feedback in both cases.
function withFeedback(api: ProductsApi, toast: Toaster): ProductsApi {
  async function report<TResult>(action: () => Promise<TResult>, successText: string, failureText: string): Promise<TResult> {
    try {
      const result = await action();
      toast.success(successText);
      return result;
    } catch (error) {
      toast.error(`${failureText}${error instanceof Error && error.message !== '' ? `: ${error.message}` : '.'}`);
      throw error;
    }
  }
  return {
    ...api,
    createProduct: (input) => report(() => api.createProduct(input), 'Produto criado.', 'Não foi possível criar o produto'),
    updateProduct: (productId, input) => report(() => api.updateProduct(productId, input), 'Produto atualizado.', 'Não foi possível atualizar o produto'),
    deleteProduct: (productId) => report(() => api.deleteProduct(productId), 'Produto removido.', 'Não foi possível remover o produto'),
    // Batch actions answer once for the whole selection, not once per product.
    updateProducts: async (ids, input) => {
      const result = await (api.updateProducts?.(ids, input) ?? Promise.resolve({ succeeded: 0, failed: ids.length }));
      if (result.failed === 0) toast.success(result.succeeded === 1 ? 'Produto atualizado.' : `${result.succeeded} produtos atualizados.`);
      else toast.error(`${result.failed} de ${ids.length} produtos não foram atualizados.`);
      return result;
    },
    deleteProducts: async (ids) => {
      const result = await (api.deleteProducts?.(ids) ?? Promise.resolve({ succeeded: 0, failed: ids.length }));
      if (result.failed === 0) toast.success(result.succeeded === 1 ? 'Produto removido.' : `${result.succeeded} produtos removidos.`);
      else toast.error(`${result.failed} de ${ids.length} produtos não foram removidos.`);
      return result;
    },
  };
}

export function CatalogPage(): ReactNode {
  const toast = useToast();
  const feedbackApi = useMemo(() => withFeedback(productsApi, toast), [toast]);
  const [area, setArea] = useState<ProductsWorkspaceArea>(PRODUCTS_WORKSPACE_AREA.PRODUCTS);
  const urlFilters = useUrlFilters(PRODUCTS_LIST_QUERY_KEYS);
  const listQuery = useMemo(() => parseProductsListQuery(urlFilters.values), [urlFilters.values]);
  const { update } = urlFilters;
  const handleQueryChange = useCallback((next: ProductsListQuery): void => update(serializeProductsListQuery(next)), [update]);
  const listing = useMemo<ProductsListingOptions>(() => ({ ...LISTING_SELECTS, labels: { searchLabel: 'Buscar' }, query: listQuery, onQueryChange: handleQueryChange }), [listQuery, handleQueryChange]);
  const [sections, setSections] = useState<readonly Section[]>([]);

  useEffect(() => {
    let isActive = true;
    listSections().then((loaded) => { if (isActive) setSections(loaded); }).catch(() => undefined);
    return () => { isActive = false; };
  }, []);

  return (
    <>
      <PageHeader title="Cardápio e pacotes" subtitle="O que o robô e o site oferecem: pratos por categoria e pacotes de hospedagem e eventos." />
      <CatalogTabs />
      <ProductsProvider api={feedbackApi} config={PRODUCTS_CONFIG}>
        {/* Keyed by the tab: switching tabs remounts the workspace, which closes an open product drawer. */}
        <div className="sdk-panel"><ProductsWorkspace key={area} area={area} onAreaChange={setArea} sections={sections} listing={listing} /></div>
      </ProductsProvider>
    </>
  );
}
