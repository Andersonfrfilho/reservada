// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import { BrandImage } from '../components/BrandImage';
import { PasswordInput } from '../components/PasswordInput';
import { useSiteName } from '../context/SiteContext';
import { PASSWORD_MINIMUM_LENGTH } from '../lib/passwordStrength';
import { AdaAttribution } from '../showcase/components/AdaAttribution';
import { Icon } from '../showcase/components/Icon';
import { PortalField } from '../showcase/components/PortalField';

export function ResetPasswordPage(): ReactNode {
  const [parameters] = useSearchParams();
  const token = parameters.get('token') ?? '';
  const siteName = useSiteName();
  const [password, setPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDone, setIsDone] = useState(false);

  useEffect(() => {
    document.title = `Nova senha — ${siteName}`;
  }, [siteName]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (password.length < PASSWORD_MINIMUM_LENGTH) return setError(`A senha precisa de pelo menos ${PASSWORD_MINIMUM_LENGTH} caracteres.`);
    if (password !== repeated) return setError('As duas senhas precisam ser iguais.');
    setIsSubmitting(true);
    setError(undefined);
    try {
      await publicApi.confirmGuestPasswordReset({ token, password });
      setIsDone(true);
    } catch (caught: unknown) {
      setError(describeError(caught));
    }
    setIsSubmitting(false);
  }

  return (
    <div className="showcase account-page js-motion">
      <header className="account-header">
        <Link className="account-brand" to="/" aria-label={`Voltar ao site de ${siteName}`}><BrandImage variant="mark" alt="" /><span>{siteName}</span></Link>
      </header>
      <main className="account-main" id="accountMain">
        <section className="login-card" aria-labelledby="resetTitle">
          <h1 id="resetTitle">Criar nova senha</h1>
          {isDone ? (
            <>
              <p className="empty-note is-success" role="status"><Icon name="check-circle" />Senha alterada. Entre com a nova senha.</p>
              <Link className="btn btn-primary" to="/conta"><Icon name="log-in" />Entrar</Link>
            </>
          ) : (
            <form className="login-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
              <PortalField id="reset-password" label="Nova senha" icon="lock" error={undefined}>
                <PasswordInput id="reset-password" value={password} onChange={setPassword} autoComplete="new-password" shouldShowStrength />
              </PortalField>
              <PortalField id="reset-repeat" label="Repita a senha" icon="lock" error={undefined}>
                <PasswordInput id="reset-repeat" value={repeated} onChange={setRepeated} autoComplete="new-password" />
              </PortalField>
              {error !== undefined && <p className="empty-note" role="alert"><Icon name="x-circle" />{error}</p>}
              <button id="reset-submit" type="submit" className="btn btn-primary" disabled={isSubmitting || token === ''}>
                <Icon name="check" />{isSubmitting ? 'Salvando…' : 'Salvar nova senha'}
              </button>
            </form>
          )}
        </section>
      </main>
      <footer className="site-footer"><AdaAttribution /></footer>
    </div>
  );
}
