// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';
import { PRODUCT_OPTIONAL_FIELD, ProductsProvider, ProductsWorkspace, type ProductsConfig, type Section } from '@adatechnology/products-ui';

import { listSections, productsApi } from '@/catalog/productsApi';
import { PageHeader } from '@/ui/PageHeader';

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

export function CatalogPage(): ReactNode {
  const [sections, setSections] = useState<readonly Section[]>([]);

  useEffect(() => {
    let isActive = true;
    listSections().then((loaded) => { if (isActive) setSections(loaded); }).catch(() => undefined);
    return () => { isActive = false; };
  }, []);

  return (
    <>
      <PageHeader title="Cardápio e pacotes" subtitle="O que o robô e o site oferecem: pratos por categoria e pacotes de hospedagem e eventos." />
      <ProductsProvider api={productsApi} config={PRODUCTS_CONFIG}>
        <div className="sdk-panel"><ProductsWorkspace sections={sections} /></div>
      </ProductsProvider>
    </>
  );
}
