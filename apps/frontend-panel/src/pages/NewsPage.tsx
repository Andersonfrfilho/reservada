// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { ContentProvider, ContentWorkspace, type RenderSelect } from '@adatechnology/content-ui';
import '@adatechnology/content-ui/styles.css';

import { useAuth } from '@/auth/AuthContext';
import { contentAdminApi } from '@/content/contentApi';
import { DateTimeInput } from '@/ui/DateTimeInput';
import { PageHeader } from '@/ui/PageHeader';
import { SelectMenu } from '@/ui/SelectMenu';

// The panel's select menu (label + listbox) in place of the native <select> in the list's dialogs.
const renderSelect: RenderSelect = (props) => (
  <div className="field"><label htmlFor={props.id}>{props.label}</label><SelectMenu {...props} /></div>
);

// Blog "Novidades" of the site: list and editor (formatting toolbar, preview, cover, tags, SEO, scheduling with the panel's date/time pickers) from `@adatechnology/content-ui`.
export function NewsPage(): ReactNode {
  const { staff } = useAuth();
  const { search } = useLocation();
  return (
    <>
      <PageHeader title="Novidades" subtitle="Posts do blog do site: escreva, agende e publique. Rascunho não aparece para o público." />
      <ContentProvider adminApi={contentAdminApi} locale="pt-BR" messages={{ listTitle: 'Novidades' }}>
        <div className="sdk-panel"><ContentWorkspace key={search} newPostDefaults={{ authorName: staff?.tenant.name ?? '' }} renderDateTimeInput={(props) => <DateTimeInput {...props} />} renderSelect={renderSelect} syncUrl /></div>
      </ContentProvider>
    </>
  );
}
