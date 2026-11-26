// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { ContentProvider, ContentWorkspace } from '@adatechnology/content-ui';
import '@adatechnology/content-ui/styles.css';

import { useAuth } from '@/auth/AuthContext';
import { contentAdminApi } from '@/content/contentApi';
import { DateTimeInput } from '@/ui/DateTimeInput';
import { PageHeader } from '@/ui/PageHeader';

// Blog "Novidades" of the site: list and editor (formatting toolbar, preview, cover, tags, SEO, scheduling with the panel's date/time pickers) from `@adatechnology/content-ui`.
export function NewsPage(): ReactNode {
  const { staff } = useAuth();
  return (
    <>
      <PageHeader title="Novidades" subtitle="Posts do blog do site: escreva, agende e publique. Rascunho não aparece para o público." />
      <ContentProvider adminApi={contentAdminApi} locale="pt-BR" messages={{ listTitle: 'Novidades' }}>
        <div className="sdk-panel"><ContentWorkspace newPostDefaults={{ authorName: staff?.tenant.name ?? '' }} renderDateTimeInput={(props) => <DateTimeInput {...props} />} /></div>
      </ContentProvider>
    </>
  );
}
