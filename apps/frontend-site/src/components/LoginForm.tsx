// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { useGuest } from '../context/GuestContext';
import { Icon } from '../showcase/components/Icon';
import { PortalField } from '../showcase/components/PortalField';

export function LoginForm(): ReactNode {
  const { login } = useGuest();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setIsSubmitting(true);
    setError(undefined);
    try {
      await login({ email: email.trim(), password });
    } catch (caught: unknown) {
      setError(describeError(caught));
      setIsSubmitting(false);
    }
  }

  return (
    <form className="login-form" onSubmit={(event) => void handleSubmit(event)}>
      <PortalField id="login-email" label="E-mail" icon="mail" error={undefined}>
        <input id="login-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
      </PortalField>
      <PortalField id="login-password" label="Senha" icon="lock" error={undefined}>
        <input id="login-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
      </PortalField>
      {error !== undefined && <p className="empty-note" role="alert"><Icon name="x-circle" />{error}</p>}
      <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
        <Icon name="log-in" />{isSubmitting ? 'Entrando…' : 'Entrar'}
      </button>
    </form>
  );
}
