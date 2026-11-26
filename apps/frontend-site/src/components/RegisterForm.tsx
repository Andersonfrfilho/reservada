// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { useGuest } from '../context/GuestContext';
import { isValidCpf, maskCpf } from '../lib/cpf';
import { focusNext } from '../lib/focusNext';
import { isCompletePhone, maskPhone } from '../lib/phoneMask';
import { Icon } from '../showcase/components/Icon';
import { PortalField } from '../showcase/components/PortalField';

const PHONE_FULL_LENGTH = 11;

export function RegisterForm(): ReactNode {
  const { register } = useGuest();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [cpf, setCpf] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function findProblem(): string | undefined {
    if (name.trim().length < 2) return 'Informe seu nome.';
    if (!isCompletePhone(phone)) return 'Informe o telefone com DDD.';
    if (!isValidCpf(cpf)) return 'Informe um CPF válido.';
    return undefined;
  }

  function handlePhoneChange(raw: string): void {
    const masked = maskPhone(raw);
    setPhone(masked);
    if (masked.replace(/\D/g, '').length === PHONE_FULL_LENGTH) focusNext('register-cpf');
  }

  function handleCpfChange(raw: string): void {
    const masked = maskCpf(raw);
    setCpf(masked);
    if (isValidCpf(masked)) focusNext('register-submit');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const problem = findProblem();
    setError(problem);
    if (problem !== undefined) return;
    setIsSubmitting(true);
    try {
      await register({ name: name.trim(), phone, cpf: cpf.replace(/\D/g, '') });
    } catch (caught: unknown) {
      setError(describeError(caught));
      setIsSubmitting(false);
    }
  }

  return (
    <form className="login-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <PortalField id="register-name" label="Nome" icon="user" error={undefined}>
        <input id="register-name" type="text" autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} />
      </PortalField>
      <PortalField id="register-phone" label="Telefone" icon="phone" error={undefined}>
        <input id="register-phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(00) 99999-9999" required value={phone} onChange={(event) => handlePhoneChange(event.target.value)} />
      </PortalField>
      <PortalField id="register-cpf" label="CPF" icon="lock" hint="só para você entrar depois" error={undefined}>
        <input id="register-cpf" type="text" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" required value={cpf} onChange={(event) => handleCpfChange(event.target.value)} />
      </PortalField>
      {error !== undefined && <p className="empty-note" role="alert"><Icon name="x-circle" />{error}</p>}
      <button id="register-submit" type="submit" className="btn btn-primary" disabled={isSubmitting}>
        <Icon name="user" />{isSubmitting ? 'Criando conta…' : 'Criar conta'}
      </button>
    </form>
  );
}
