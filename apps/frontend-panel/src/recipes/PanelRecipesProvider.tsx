// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { RecipesProvider, type RenderSelect } from '@adatechnology/recipes-ui';
import '@adatechnology/recipes-ui/styles.css';
import type { ReactNode } from 'react';

import { SelectMenu } from '@/ui/SelectMenu';

import { recipesApi } from './recipesApi';

import '@/styles/recipes.css';

// The panel's select menu (label + listbox) in place of the SDK's own list.
const renderSelect: RenderSelect = (props) => (
  <div className="field"><label htmlFor={props.id}>{props.label}</label><SelectMenu {...props} /></div>
);

// Insumos, fichas técnicas and the shopping list (`@adatechnology/recipes-ui`) on the panel palette and selects.
export function PanelRecipesProvider({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <RecipesProvider api={recipesApi} renderSelect={renderSelect}>
      <div className="sdk-panel reservada-recipes">{children}</div>
    </RecipesProvider>
  );
}
