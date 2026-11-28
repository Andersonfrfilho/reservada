// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';

import '@/styles/bot.css';
import '@/styles/company.css';
import '@/styles/packageRules.css';

const TABS = [
  { to: '/cardapio', label: 'Cardápio e pacotes' },
  { to: '/cardapio/regras', label: 'Regras dos pacotes' },
  { to: '/cardapio/insumos', label: 'Insumos' },
  { to: '/cardapio/fichas', label: 'Fichas técnicas' },
  { to: '/cardapio/compras', label: 'Lista de compras' },
  { to: '/cardapio/opcionais', label: 'Opcionais' },
  { to: '/cardapio/unidades', label: 'Unidades' },
] as const;

// The screens of the catalog: products (SDK screen), package rules, optional extras and the bookable units. NavLink marks the open one with aria-current.
export function CatalogTabs(): ReactNode {
  return (
    <nav className="tabs catalog-tabs" aria-label="Seções do cardápio">
      {TABS.map((tab) => <NavLink key={tab.to} to={tab.to} end className={({ isActive }) => (isActive ? 'tab is-active' : 'tab')}>{tab.label}</NavLink>)}
    </nav>
  );
}
