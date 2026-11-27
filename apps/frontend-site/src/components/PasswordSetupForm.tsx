// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { useGuest } from '../context/GuestContext';
import { isValidCpf, maskCpf } from '../lib/cpf';
import { isCompletePhone, maskPhone } from '../lib/phoneMask';
import { PASSWORD_MINIMUM_LENGTH } from '../lib/passwordStrength';
import { Icon } from '../showcase/components/Icon';
import { PortalField } from '../showcase/components/PortalField';
import { PasswordInput } from './PasswordInput';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type PasswordSetupFormProps = { readonly initialPhone: string; readonly onBack: () => void };

// Accounts that predate passwords: the CPF is confirmed once, then the guest creates the password (and an e-mail to recover it).
export function PasswordSetupForm({ initialPhone, onBack }: PasswordSetupFormProps): ReactNode {
  const { setupPassword } = useGuest();
  const [phone, setPhone] = useState(maskPhone(initialPhone));
  const [cpf, setCpf] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function findProblem(): string | undefined {
    if (!isCompletePhone(phone)) return 'Informe o telefone com DDD.';
    if (!isValidCpf(cpf)) return 'Informe um CPF válido.';
    if (!EMAIL_PATTERN.test(email.trim())) return 'Informe um e-mail válido.';
    if (password.length < PASSWORD_MINIMUM_LENGTH) return `A senha precisa de pelo menos ${PASSWORD_MINIMUM_LENGTH} caracteres.`;
    return undefined;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const problem = findProblem();
    setError(problem);
    if (problem !== undefined) return;
    setIsSubmitting(true);
    try {
      await setupPassword({ phone, cpf: cpf.replace(/\D/g, ''), email: email.trim(), password });
    } catch (caught: unknown) {
      setError(describeError(caught));
      setIsSubmitting(false);
    }
  }

  return (
    <form className="login-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <h2 className="auth-subtitle">Crie sua senha</h2>
      <p className="auth-lead">Sua conta já existe. Confirme o CPF uma vez e escolha uma senha: dali em diante você entra só com ela.</p>
      <PortalField id="setup-phone" label="Telefone" icon="phone" error={undefined}>
        <input id="setup-phone" type="tel" inputMode="tel" autoComplete="tel-national" required value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} />
      </PortalField>
      <PortalField id="setup-cpf" label="CPF" icon="receipt" error={undefined}>
        <input id="setup-cpf" type="text" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" required value={cpf} onChange={(event) => setCpf(maskCpf(event.target.value))} />
      </PortalField>
      <PortalField id="setup-email" label="E-mail" icon="mail" hint="para recuperar a senha" error={undefined}>
        <input id="setup-email" type="email" inputMode="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
      </PortalField>
      <PortalField id="setup-password" label="Nova senha" icon="lock" error={undefined}>
        <PasswordInput id="setup-password" value={password} onChange={setPassword} autoComplete="new-password" shouldShowStrength />
      </PortalField>
      {error !== undefined && <p className="empty-note" role="alert"><Icon name="x-circle" />{error}</p>}
      <button id="setup-submit" type="submit" className="btn btn-primary" disabled={isSubmitting}>
        <Icon name="check" />{isSubmitting ? 'Salvando…' : 'Criar senha e entrar'}
      </button>
      <button type="button" className="btn btn-ghost btn-small" onClick={onBack}><Icon name="arrow-left" /><span>Voltar</span></button>
    </form>
  );
}
