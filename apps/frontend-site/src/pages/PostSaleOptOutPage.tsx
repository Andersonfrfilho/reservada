// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { ApiError, describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import { BrandImage } from '../components/BrandImage';
import { useSiteName } from '../context/SiteContext';
import { t } from '../i18n/messages';
import { AdaAttribution } from '../showcase/components/AdaAttribution';
import { Icon } from '../showcase/components/Icon';

type OptOutState =
  | { readonly status: 'idle' }
  | { readonly status: 'working' }
  | { readonly status: 'done' }
  | { readonly status: 'failed'; readonly message: string };

// The link at the foot of the post-sale messages lands here; nothing changes until the guest presses Confirm.
export function PostSaleOptOutPage(): ReactNode {
  const [parameters] = useSearchParams();
  const token = parameters.get('t') ?? '';
  const siteName = useSiteName();
  const [state, setState] = useState<OptOutState>(token ? { status: 'idle' } : { status: 'failed', message: t('account.postSaleOptOut.invalidLink') });

  useEffect(() => {
    document.title = t('account.postSaleOptOut.docTitle', { siteName });
  }, [siteName]);

  async function handleConfirm(): Promise<void> {
    setState({ status: 'working' });
    try {
      await publicApi.optOutPostSale(token);
      setState({ status: 'done' });
    } catch (caught: unknown) {
      const isInvalidLink = caught instanceof ApiError && (caught.status === 400 || caught.status === 404);
      setState({ status: 'failed', message: isInvalidLink ? t('account.postSaleOptOut.invalidLink') : describeError(caught) });
    }
  }

  const isPending = state.status === 'idle' || state.status === 'working';

  return (
    <div className="showcase account-page js-motion">
      <header className="account-header">
        <Link className="account-brand" to="/" aria-label={t('account.page.backToSite', { siteName })}><BrandImage variant="mark" alt="" /><span>{siteName}</span></Link>
      </header>
      <main className="account-main" id="accountMain">
        <section className="login-card" aria-labelledby="optOutTitle">
          <h1 id="optOutTitle">{t('account.postSaleOptOut.heading')}</h1>
          {isPending && <p>{t('account.postSaleOptOut.intro')}</p>}
          {isPending && (
            <button type="button" className="btn btn-primary" disabled={state.status === 'working'} onClick={() => { void handleConfirm(); }}>
              <Icon name="check-circle" />{state.status === 'working' ? t('account.postSaleOptOut.working') : t('account.postSaleOptOut.confirm')}
            </button>
          )}
          {state.status === 'done' && <p className="empty-note is-success" role="status"><Icon name="check-circle" />{t('account.postSaleOptOut.done')}</p>}
          {state.status === 'failed' && <p className="empty-note" role="alert"><Icon name="x-circle" />{state.message}</p>}
          <Link className="btn btn-ghost" to="/">{t('account.postSaleOptOut.backToSite')}</Link>
        </section>
      </main>
      <footer className="site-footer"><AdaAttribution /></footer>
    </div>
  );
}
