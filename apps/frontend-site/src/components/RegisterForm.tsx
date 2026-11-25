// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { useGuest } from '../context/GuestContext';
import { isCompletePhone, maskPhone } from '../lib/phoneMask';
import { FormField } from './FormField';

const MIN_PASSWORD_LENGTH = 8;

export function RegisterForm(): ReactNode {
  const { register } = useGuest();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function findProblem(): string | undefined {
    if (name.trim().length < 2) return 'Informe seu nome.';
    if (!isCompletePhone(phone)) return 'Informe o WhatsApp com DDD.';
    if (password.length < MIN_PASSWORD_LENGTH) return `A senha precisa ter ao menos ${MIN_PASSWORD_LENGTH} caracteres.`;
    if (password !== confirmation) return 'As senhas não conferem.';
    return undefined;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const problem = findProblem();
    setError(problem);
    if (problem !== undefined) return;
    setIsSubmitting(true);
    try {
      await register({ name: name.trim(), email: email.trim(), phone, password });
    } catch (caught: unknown) {
      setError(describeError(caught));
      setIsSubmitting(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <FormField id="register-name" label="Nome">
        {() => <input id="register-name" type="text" autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} />}
      </FormField>
      <FormField id="register-email" label="E-mail">
        {() => <input id="register-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />}
      </FormField>
      <FormField id="register-phone" label="WhatsApp">
        {() => <input id="register-phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(35) 99999-9999" required value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} />}
      </FormField>
      <FormField id="register-password" label="Senha" hint="Mínimo de 8 caracteres.">
        {(describedBy) => <input id="register-password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required aria-describedby={describedBy} value={password} onChange={(event) => setPassword(event.target.value)} />}
      </FormField>
      <FormField id="register-confirmation" label="Confirmar senha">
        {() => <input id="register-confirmation" type="password" autoComplete="new-password" required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />}
      </FormField>
      {error !== undefined && <p className="notice notice-error" role="alert">{error}</p>}
      <button type="submit" className="btn btn-primary btn-block" disabled={isSubmitting}>
        {isSubmitting ? 'Criando conta…' : 'Criar conta'}
      </button>
    </form>
  );
}
