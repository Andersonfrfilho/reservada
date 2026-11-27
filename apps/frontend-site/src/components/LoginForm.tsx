// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { ApiError, describeError } from '../api/ApiError';
import { useGuest } from '../context/GuestContext';
import { Icon } from '../showcase/components/Icon';
import { PortalField } from '../showcase/components/PortalField';
import { PasswordInput } from './PasswordInput';

const PASSWORD_SETUP_REQUIRED = 'GUEST_PASSWORD_SETUP_REQUIRED';

type LoginFormProps = { readonly onForgotPassword: () => void; readonly onPasswordSetupRequired: (identifier: string) => void };

export function LoginForm({ onForgotPassword, onPasswordSetupRequired }: LoginFormProps): ReactNode {
  const { login } = useGuest();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (identifier.trim().length < 3 || password.length === 0) {
      setError('Informe seu e-mail ou telefone e a senha.');
      return;
    }
    setIsSubmitting(true);
    setError(undefined);
    try {
      await login({ identifier: identifier.trim(), password });
    } catch (caught: unknown) {
      if (caught instanceof ApiError && caught.code === PASSWORD_SETUP_REQUIRED) onPasswordSetupRequired(identifier.trim());
      else setError(describeError(caught));
      setIsSubmitting(false);
    }
  }

  return (
    <form className="login-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <PortalField id="login-identifier" label="E-mail ou telefone" icon="user" error={undefined}>
        <input id="login-identifier" type="text" inputMode="email" autoComplete="username" placeholder="voce@email.com ou (00) 99999-9999" required value={identifier} onChange={(event) => setIdentifier(event.target.value)} />
      </PortalField>
      <PortalField id="login-password" label="Senha" icon="lock" error={undefined}>
        <PasswordInput id="login-password" value={password} onChange={setPassword} autoComplete="current-password" />
      </PortalField>
      {error !== undefined && <p className="empty-note" role="alert"><Icon name="x-circle" />{error}</p>}
      <button id="login-submit" type="submit" className="btn btn-primary" disabled={isSubmitting}>
        <Icon name="log-in" />{isSubmitting ? 'Entrando…' : 'Entrar'}
      </button>
      <button type="button" className="btn btn-ghost btn-small" onClick={onForgotPassword}><Icon name="key" /><span>Esqueci minha senha</span></button>
    </form>
  );
}
