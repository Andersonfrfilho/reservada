// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { PRODUCT_OPTIONAL_FIELD, PRODUCTS_WORKSPACE_AREA, ProductsProvider, ProductsWorkspace, type ProductsApi, type ProductsConfig, type ProductsWorkspaceArea, type Section } from '@adatechnology/products-ui';

import { listSections, productsApi } from '@/catalog/productsApi';
import { PageHeader } from '@/ui/PageHeader';
import { useToast } from '@/ui/Toast';

// Menu (sections = categories, serving schedule, photo) and packages (price on request, capacity/includes in the
// attributes, section = lodging/event) share the products screen of `@adatechnology/products-ui`.
const PRODUCTS_CONFIG: Partial<ProductsConfig> = {
  currency: 'BRL',
  locale: 'pt-BR',
  fields: [
    PRODUCT_OPTIONAL_FIELD.SECTION, PRODUCT_OPTIONAL_FIELD.PRICE_ON_REQUEST, PRODUCT_OPTIONAL_FIELD.AVAILABILITY_SCHEDULE,
    PRODUCT_OPTIONAL_FIELD.ATTRIBUTES, PRODUCT_OPTIONAL_FIELD.SORT_ORDER,
  ],
  priceOnRequestLabel: 'Valor sob consulta',
};

type Toaster = ReturnType<typeof useToast>;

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
  };
}

export function CatalogPage(): ReactNode {
  const toast = useToast();
  const feedbackApi = useMemo(() => withFeedback(productsApi, toast), [toast]);
  const [area, setArea] = useState<ProductsWorkspaceArea>(PRODUCTS_WORKSPACE_AREA.PRODUCTS);
  const [sections, setSections] = useState<readonly Section[]>([]);

  useEffect(() => {
    let isActive = true;
    listSections().then((loaded) => { if (isActive) setSections(loaded); }).catch(() => undefined);
    return () => { isActive = false; };
  }, []);

  return (
    <>
      <PageHeader title="Cardápio e pacotes" subtitle="O que o robô e o site oferecem: pratos por categoria e pacotes de hospedagem e eventos." />
      <ProductsProvider api={feedbackApi} config={PRODUCTS_CONFIG}>
        {/* Keyed by the tab: switching tabs remounts the workspace, which closes an open product drawer. */}
        <div className="sdk-panel"><ProductsWorkspace key={area} area={area} onAreaChange={setArea} sections={sections} /></div>
      </ProductsProvider>
    </>
  );
}
