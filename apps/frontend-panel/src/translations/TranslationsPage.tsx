// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useMemo, useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { useUrlFilters } from '@/hooks/useUrlFilters';
import { useConfirm } from '@/ui/ConfirmProvider';
import { FilterBar, FilterField } from '@/ui/FilterBar';
import { PageHeader } from '@/ui/PageHeader';
import { SelectMenu } from '@/ui/SelectMenu';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import { TranslationEntityCard } from './TranslationEntityCard';
import { autoTranslateEntity, type TranslationEntity } from './translationsApi';
import { groupEntities, type CompletenessFilter } from './translationsStatus';
import { replaceTranslationEntity, useTranslations } from './translationsStore';

import './translations.css';

const COMPLETENESS_OPTIONS = [
  { id: 'all', label: 'Todas' },
  { id: 'complete', label: 'Completas' },
  { id: 'missing', label: 'Faltando' },
] as const;

function readCompleteness(value: string | undefined): CompletenessFilter {
  return value === 'complete' || value === 'missing' ? value : 'all';
}

// Panel > Traduções (settings:manage): the company's site, catalogue and FAQ texts in English, Spanish and Chinese.
export function TranslationsPage(): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const { editor, error, isLoading, reload } = useTranslations();
  const { values, update } = useUrlFilters<string>(['q', 'situation']);
  const [autoTranslatingKey, setAutoTranslatingKey] = useState<string | undefined>(undefined);
  const search = values['q'] ?? '';
  const completeness = readCompleteness(values['situation']);
  const groups = useMemo(() => groupEntities({ entities: editor?.entities ?? [], search, completeness }), [editor, search, completeness]);
  const total = groups.reduce((sum, group) => sum + group.entities.length, 0);

  async function handleAutoTranslate(entity: TranslationEntity): Promise<void> {
    const isConfirmed = await confirm({ title: `Traduzir "${entity.title}" automaticamente?`, message: 'A tradução automática só preenche os campos que estão vazios. O que você já escreveu não é alterado, e dá para revisar e corrigir depois.', confirmLabel: 'Traduzir' });
    if (!isConfirmed) return;
    setAutoTranslatingKey(`${entity.entityType}:${entity.entityKey}`);
    try {
      replaceTranslationEntity(await autoTranslateEntity({ entityType: entity.entityType, entityKey: entity.entityKey }));
      toast.success('Tradução automática concluída. Revise os textos.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setAutoTranslatingKey(undefined);
    }
  }

  return (
    <>
      <PageHeader title="Traduções" subtitle="Os textos do site, do cardápio e do FAQ em inglês, espanhol e chinês. O português é o texto original." />
      <FilterBar searchId="tr-search" searchValue={search} searchPlaceholder="Título ou nome do campo" onSearchChange={(text) => update({ q: text })} hasActiveFilters={search !== '' || completeness !== 'all'}
        onClear={() => update({ q: '', situation: '' })} total={editor === undefined ? undefined : total}>
        <FilterField id="tr-situation" label="Situação"><SelectMenu id="tr-situation" label="Situação" options={COMPLETENESS_OPTIONS} value={completeness} onChange={(next) => update({ situation: next === 'all' ? '' : next })} /></FilterField>
      </FilterBar>
      {isLoading && editor === undefined ? <LoadingState label="Carregando traduções…" /> : null}
      {error !== undefined && editor === undefined ? <ErrorState message={error} onRetry={reload} /> : null}
      {editor !== undefined && total === 0 ? <EmptyState title="Nenhum texto encontrado" hint="Ajuste a busca ou a situação, ou preencha mais textos em português." /> : null}
      {groups.map((group) => (
        <section className="card tr-group" key={group.entityType} aria-label={group.label}>
          <h2>{group.label} <span className="muted tr-group-count">{group.entities.length}</span></h2>
          <ul className="tr-entities">
            {group.entities.map((entity) => (
              <TranslationEntityCard key={`${entity.entityType}:${entity.entityKey}`} entity={entity} isAutoTranslateAvailable={editor?.isAutoTranslateAvailable ?? false}
                isAutoTranslating={autoTranslatingKey === `${entity.entityType}:${entity.entityKey}`} onAutoTranslate={(target) => void handleAutoTranslate(target)} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
