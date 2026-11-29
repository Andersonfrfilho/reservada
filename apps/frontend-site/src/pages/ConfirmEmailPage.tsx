// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import { BrandImage } from '../components/BrandImage';
import { useSiteName } from '../context/SiteContext';
import { t } from '../i18n/messages';
import { AdaAttribution } from '../showcase/components/AdaAttribution';
import { Icon } from '../showcase/components/Icon';

type ConfirmState = { readonly status: 'working' } | { readonly status: 'done' } | { readonly status: 'failed'; readonly message: string };

// The link in the e-mail lands here: it works once, and a link that no longer works says so and points back to the account.
export function ConfirmEmailPage(): ReactNode {
  const [parameters] = useSearchParams();
  const token = parameters.get('token') ?? '';
  const siteName = useSiteName();
  const [state, setState] = useState<ConfirmState>({ status: 'working' });

  useEffect(() => {
    document.title = t('account.confirmEmail.docTitle', { siteName });
    let isActive = true;
    publicApi.confirmGuestEmail(token)
      .then(() => { if (isActive) setState({ status: 'done' }); })
      .catch((caught: unknown) => { if (isActive) setState({ status: 'failed', message: describeError(caught) }); });
    return () => { isActive = false; };
  }, [token, siteName]);

  return (
    <div className="showcase account-page js-motion">
      <header className="account-header">
        <Link className="account-brand" to="/" aria-label={t('account.page.backToSite', { siteName })}><BrandImage variant="mark" alt="" /><span>{siteName}</span></Link>
      </header>
      <main className="account-main" id="accountMain">
        <section className="login-card" aria-labelledby="confirmTitle">
          <h1 id="confirmTitle">{t('account.confirmEmail.heading')}</h1>
          {state.status === 'working' && <p className="showcase-state" role="status">{t('account.confirmEmail.working')}</p>}
          {state.status === 'done' && <p className="empty-note is-success" role="status"><Icon name="check-circle" />{t('account.confirmEmail.done')}</p>}
          {state.status === 'failed' && <p className="empty-note" role="alert"><Icon name="x-circle" />{state.message}</p>}
          <Link className="btn btn-primary" to="/conta"><Icon name="user" />{t('account.confirmEmail.goToAccount')}</Link>
        </section>
      </main>
      <footer className="site-footer"><AdaAttribution /></footer>
    </div>
  );
}
