// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import { Icon } from '../showcase/components/Icon';
import { PortalField } from '../showcase/components/PortalField';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The answer is the same whether or not the e-mail has an account, so the screen never confirms one.
export function ForgotPasswordForm({ onBack }: { readonly onBack: () => void }): ReactNode {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSent, setIsSent] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('Informe um e-mail válido.');
      return;
    }
    setIsSubmitting(true);
    setError(undefined);
    try {
      await publicApi.requestGuestPasswordReset(email.trim());
      setIsSent(true);
    } catch (caught: unknown) {
      setError(describeError(caught));
    }
    setIsSubmitting(false);
  }

  return (
    <form className="login-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <h2 className="auth-subtitle">Esqueci minha senha</h2>
      {isSent ? (
        <p className="empty-note is-success" role="status"><Icon name="check-circle" />Se existir uma conta com esse e-mail, enviamos o link para criar uma nova senha. Olhe também o spam.</p>
      ) : (
        <>
          <p className="auth-lead">Digite o e-mail da conta. Enviamos um link para você criar uma nova senha.</p>
          <PortalField id="forgot-email" label="E-mail" icon="mail" error={undefined}>
            <input id="forgot-email" type="email" inputMode="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </PortalField>
          {error !== undefined && <p className="empty-note" role="alert"><Icon name="x-circle" />{error}</p>}
          <button id="forgot-submit" type="submit" className="btn btn-primary" disabled={isSubmitting}>
            <Icon name="mail" />{isSubmitting ? 'Enviando…' : 'Enviar o link'}
          </button>
          <p className="auth-lead"><Icon name="whatsapp" /> Sua conta não tem e-mail? Peça o link à equipe pelo WhatsApp.</p>
        </>
      )}
      <button type="button" className="btn btn-ghost btn-small" onClick={onBack}><Icon name="arrow-left" /><span>Voltar</span></button>
    </form>
  );
}
