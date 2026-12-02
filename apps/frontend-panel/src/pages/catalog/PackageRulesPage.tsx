// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';

import { loadPackageRules } from '@/api/packageRulesApi';
import { useResource } from '@/hooks/useResource';
import { Icon } from '@/ui/Icon';
import { PageHeader } from '@/ui/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';

import { CatalogTabs } from './CatalogTabs';
import { PackageRulesEditor } from './packageRules/PackageRulesEditor';
import { summarizeRules } from './packageRules/rulesSummary';

const PACKAGE_PARAM = 'pacote';
const EDITOR_ID = 'rules-editor';

// Booking rules, prices, units and content of each package (spec 006): the list on the left with a one-line summary,
// the editor on the right (stacked on a phone). The open package is in the URL.
export function PackageRulesPage(): ReactNode {
  const resource = useResource(loadPackageRules, []);
  const [searchParams, setSearchParams] = useSearchParams();
  const data = resource.data;
  const selectedId = searchParams.get(PACKAGE_PARAM) ?? data?.packages[0]?.id ?? '';
  const selected = data?.packages.find((item) => item.id === selectedId);

  // On a phone the editor sits below the list: picking a package brings it into view.
  function handleSelect(packageId: string): void {
    setSearchParams({ [PACKAGE_PARAM]: packageId }, { replace: true });
    const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.requestAnimationFrame(() => document.getElementById(EDITOR_ID)?.scrollIntoView({ behavior: isReduced ? 'auto' : 'smooth', block: 'start' }));
  }

  return (
    <>
      <PageHeader title="Cardápio e pacotes" subtitle="Quando cada pacote pode ser reservado, quanto custa e quais unidades ele ocupa." />
      <CatalogTabs />
      {resource.isLoading && !data ? <LoadingState /> : null}
      {resource.error ? <ErrorState message={resource.error} onRetry={resource.reload} /> : null}
      {data && data.packages.length === 0 ? <EmptyState title="Nenhum pacote ainda" hint="Crie os pacotes em Cardápio e pacotes; as regras aparecem aqui." /> : null}
      {data && data.packages.length > 0 ? (
        <div className="rules-layout">
          <nav className="rules-list" aria-label="Pacotes">
            {(['lodging', 'event'] as const).map((category) => (
              <div key={category} className="rules-group">
                <h2>{category === 'lodging' ? 'Hospedagem' : 'Eventos'}</h2>
                <ul>
                  {data.packages.filter((item) => item.category === category).map((item) => (
                    <li key={item.id}>
                      <button type="button" className="rules-item" aria-current={item.id === selectedId ? 'true' : undefined}
                        onClick={() => handleSelect(item.id)}>
                        <strong>{item.name}{item.isPaused ? <span className="chip chip-gray">Pausado</span> : null}</strong>
                        <small>{summarizeRules({ item, draft: { details: item.details, resourceIds: item.resourceIds, holdsCheckoutDay: item.holdsCheckoutDay }, units: data.resources, packages: data.packages })}</small>
                        <Icon name="chevron-right" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
          {selected ? <div id={EDITOR_ID} className="rules-editor-anchor"><PackageRulesEditor key={`${selected.id}-${JSON.stringify(selected.details)}-${selected.resourceIds.join()}`} item={selected} packages={data.packages} units={data.resources} onSaved={resource.reload} /></div> : null}
        </div>
      ) : null}
    </>
  );
}
