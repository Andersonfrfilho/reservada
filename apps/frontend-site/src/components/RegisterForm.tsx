// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { useGuest } from '../context/GuestContext';
import { t } from '../i18n/messages';
import { isValidCpf, maskCpf } from '../lib/cpf';
import { focusNext } from '../lib/focusNext';
import { isCompletePhone, maskPhone } from '../lib/phoneMask';
import { PASSWORD_MINIMUM_LENGTH } from '../lib/passwordStrength';
import { Icon } from '../showcase/components/Icon';
import { PortalField } from '../showcase/components/PortalField';
import { PasswordInput } from './PasswordInput';

const PHONE_FULL_LENGTH = 11;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type RegisterFormProps = { readonly initialEmail?: string | undefined };

export function RegisterForm({ initialEmail }: RegisterFormProps): ReactNode {
  const { register } = useGuest();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [cpf, setCpf] = useState('');
  const [email, setEmail] = useState(initialEmail ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function findProblem(): string | undefined {
    if (name.trim().length < 2) return t('common.validation.name');
    if (!isCompletePhone(phone)) return t('common.validation.phone');
    if (!isValidCpf(cpf)) return t('common.validation.cpf');
    if (!EMAIL_PATTERN.test(email.trim())) return t('common.validation.email');
    if (password.length < PASSWORD_MINIMUM_LENGTH) return t('common.validation.passwordLength', { minimum: PASSWORD_MINIMUM_LENGTH });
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
    if (isValidCpf(masked)) focusNext('register-email');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const problem = findProblem();
    setError(problem);
    if (problem !== undefined) return;
    setIsSubmitting(true);
    try {
      await register({ name: name.trim(), phone, cpf: cpf.replace(/\D/g, ''), email: email.trim(), password });
    } catch (caught: unknown) {
      setError(describeError(caught));
      setIsSubmitting(false);
    }
  }

  return (
    <form className="login-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <PortalField id="register-name" label={t('common.name')} icon="user" error={undefined}>
        <input id="register-name" type="text" autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} />
      </PortalField>
      <PortalField id="register-phone" label={t('common.phone')} icon="phone" error={undefined}>
        <input id="register-phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(00) 99999-9999" required value={phone} onChange={(event) => handlePhoneChange(event.target.value)} />
      </PortalField>
      <PortalField id="register-cpf" label={t('common.cpf')} icon="receipt" hint={t('account.register.cpfHint')} error={undefined}>
        <input id="register-cpf" type="text" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" required value={cpf} onChange={(event) => handleCpfChange(event.target.value)} />
      </PortalField>
      <PortalField id="register-email" label={t('common.email')} icon="mail" hint={t('account.setup.emailHint')} error={undefined}>
        <input id="register-email" type="email" inputMode="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
      </PortalField>
      <PortalField id="register-password" label={t('common.password')} icon="lock" error={undefined}>
        <PasswordInput id="register-password" value={password} onChange={setPassword} autoComplete="new-password" shouldShowStrength />
      </PortalField>
      {error !== undefined && <p className="empty-note" role="alert"><Icon name="x-circle" />{error}</p>}
      <button id="register-submit" type="submit" className="btn btn-primary" disabled={isSubmitting}>
        <Icon name="user" />{isSubmitting ? t('account.register.submitting') : t('account.register.submit')}
      </button>
    </form>
  );
}
