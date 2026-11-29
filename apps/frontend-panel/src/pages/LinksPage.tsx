// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { LinkHubHeader, LinkHubWorkspace, type LinkHubLocaleOption } from '@adatechnology/link-hub-ui';
import '@adatechnology/link-hub-ui/styles.css';

import { useTenantBrand } from '@/brand/TenantBrandContext';
import { linkHubAdminApi } from '@/linkHub/linkHubApi';
import { BrandImage } from '@/ui/BrandImage';
import { Icon } from '@/ui/Icon';
import { PageHeader } from '@/ui/PageHeader';
import '@/styles/linkHub.css';

// Portuguese is the base text; the other site languages are optional translations of each button.
const TRANSLATION_LOCALES: readonly LinkHubLocaleOption[] = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'zh-CN', label: '中文 (简体)' },
];
const PUBLIC_PAGE_PATH = '/links';

// The page that goes in the Instagram bio: buttons, order, on/off, icons, translations and clicks from `@adatechnology/link-hub-ui`.
export function LinksPage(): ReactNode {
  const { name } = useTenantBrand();
  const previewHeader = <LinkHubHeader logo={<BrandImage variant="mark" alt="" />} name={name} />;
  const publicPageLink = (
    <a className="btn btn-secondary btn-small links-public-link" href={PUBLIC_PAGE_PATH} target="_blank" rel="noopener noreferrer">
      <Icon name="arrow-right" />Abrir a página em nova aba
    </a>
  );
  return (
    <>
      <PageHeader title="Página de links" subtitle="Os botões da página que vai na bio do Instagram. Arraste para mudar a ordem; link desligado não aparece. A contagem de cliques não guarda nada de quem clicou." />
      <div className="sdk-panel links-workspace">
        <LinkHubWorkspace api={linkHubAdminApi} locales={TRANSLATION_LOCALES} previewHeader={previewHeader} publicPageLink={publicPageLink} showHeading={false} />
      </div>
    </>
  );
}
