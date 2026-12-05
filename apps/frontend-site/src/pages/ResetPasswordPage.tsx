// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { ApiError, describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import { BrandImage } from '../components/BrandImage';
import { NewPasswordLinkForm } from '../components/NewPasswordLinkForm';
import { PasswordInput } from '../components/PasswordInput';
import { useSiteName } from '../context/SiteContext';
import { t } from '../i18n/messages';
import { PASSWORD_MINIMUM_LENGTH } from '../lib/passwordStrength';
import { AdaAttribution } from '../showcase/components/AdaAttribution';
import { Icon } from '../showcase/components/Icon';
import { PortalField } from '../showcase/components/PortalField';

const INVALID_LINK = 'INVALID_OR_EXPIRED_LINK';

export function ResetPasswordPage(): ReactNode {
  const [parameters] = useSearchParams();
  const token = parameters.get('token') ?? '';
  // The link of a confirmed reservation creates the first password ("acao=criar"; "modo" is taken and stripped by lib/claimToken.ts); the reset link changes it.
  const isCreate = parameters.get('acao') === 'criar';
  const [isLinkDead, setIsLinkDead] = useState(token === '');
  const siteName = useSiteName();
  const [password, setPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDone, setIsDone] = useState(false);

  useEffect(() => {
    document.title = t('account.reset.docTitle', { siteName });
  }, [siteName]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (password.length < PASSWORD_MINIMUM_LENGTH) return setError(t('common.validation.passwordLength', { minimum: PASSWORD_MINIMUM_LENGTH }));
    if (password !== repeated) return setError(t('account.reset.mismatch'));
    setIsSubmitting(true);
    setError(undefined);
    try {
      await publicApi.confirmGuestPasswordReset({ token, password });
      setIsDone(true);
    } catch (caught: unknown) {
      if (caught instanceof ApiError && caught.code === INVALID_LINK) setIsLinkDead(true);
      setError(describeError(caught));
    }
    setIsSubmitting(false);
  }

  return (
    <div className="showcase account-page js-motion">
      <header className="account-header">
        <Link className="account-brand" to="/" aria-label={t('account.page.backToSite', { siteName })}><BrandImage variant="mark" alt="" /><span>{siteName}</span></Link>
      </header>
      <main className="account-main" id="accountMain">
        <section className="login-card" aria-labelledby="resetTitle">
          <h1 id="resetTitle">{t(isCreate ? 'account.reset.createHeading' : 'account.reset.heading')}</h1>
          {isDone ? (
            <>
              <p className="empty-note is-success" role="status"><Icon name="check-circle" />{t(isCreate ? 'account.reset.createDone' : 'account.reset.done')}</p>
              <Link className="btn btn-primary" to="/conta"><Icon name="log-in" />{t('account.auth.login')}</Link>
            </>
          ) : isLinkDead ? (
            <NewPasswordLinkForm />
          ) : (
            <form className="login-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
              <PortalField id="reset-password" label={t('common.newPassword')} icon="lock" error={undefined}>
                <PasswordInput id="reset-password" value={password} onChange={setPassword} autoComplete="new-password" shouldShowStrength />
              </PortalField>
              <PortalField id="reset-repeat" label={t('account.reset.repeat')} icon="lock" error={undefined}>
                <PasswordInput id="reset-repeat" value={repeated} onChange={setRepeated} autoComplete="new-password" />
              </PortalField>
              {error !== undefined && <p className="empty-note" role="alert"><Icon name="x-circle" />{error}</p>}
              <button id="reset-submit" type="submit" className="btn btn-primary" disabled={isSubmitting || token === ''}>
                <Icon name="check" />{isSubmitting ? t('common.saving') : t(isCreate ? 'account.reset.createSave' : 'account.reset.save')}
              </button>
            </form>
          )}
        </section>
      </main>
      <footer className="site-footer"><AdaAttribution /></footer>
    </div>
  );
}
