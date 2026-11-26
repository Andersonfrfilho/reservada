// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { ContentProvider, type RenderLinkProps } from '@adatechnology/content-ui';
import '@adatechnology/content-ui/styles.css';
import { Link } from 'react-router-dom';

import '../styles/news.css';
import { newsPublicApi } from './newsApi';

function renderRouterLink({ href, children, ...props }: RenderLinkProps): ReactNode {
  if (!href.startsWith('/')) return <a href={href} {...props}>{children}</a>;
  return <Link to={href} {...props}>{children}</Link>;
}

export function NewsProvider({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <ContentProvider publicApi={newsPublicApi} locale="pt-BR" renderLink={renderRouterLink}>
      {children}
    </ContentProvider>
  );
}
