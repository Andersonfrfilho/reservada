// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useMemo, type ReactNode } from 'react';
import { CommunityStoriesPage, ContentProvider, type RenderLinkProps } from '@adatechnology/content-ui';
import '@adatechnology/content-ui/styles.css';
import { Link } from 'react-router-dom';

import '../styles/news.css';
import { createCommunityProvider } from './communityApi';

function renderRouterLink({ href, children, ...props }: RenderLinkProps): ReactNode {
  if (!href.startsWith('/')) return <a href={href} {...props}>{children}</a>;
  return <Link to={href} {...props}>{children}</Link>;
}

// "Minhas histórias" of the guest area: content-ui over the community routes, with the guest-area cookie.
export function CommunityStoriesTab({ fullName }: { readonly fullName: string }): ReactNode {
  const communityApi = useMemo(() => createCommunityProvider({ fullName }), [fullName]);
  return (
    <div className="news-page">
      <ContentProvider communityApi={communityApi} locale="pt-BR" renderLink={renderRouterLink}>
        <CommunityStoriesPage />
      </ContentProvider>
    </div>
  );
}
