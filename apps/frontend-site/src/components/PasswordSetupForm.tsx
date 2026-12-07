// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { useGuest } from '../context/GuestContext';
import { t } from '../i18n/messages';
import { isValidCpf, maskCpf } from '../lib/cpf';
import { isCompletePhone, maskPhone } from '../lib/phoneMask';
import { PASSWORD_MINIMUM_LENGTH } from '../lib/passwordStrength';
import { Icon } from '../showcase/components/Icon';
import { PortalField } from '../showcase/components/PortalField';
import { NewPasswordLinkForm } from './NewPasswordLinkForm';
import { PasswordInput } from './PasswordInput';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// What was typed on the login screen: a phone fills the phone field, an e-mail fills the e-mail field.
type PasswordSetupFormProps = { readonly initialIdentifier: string; readonly onBack: () => void };

// Accounts that predate passwords: the CPF is confirmed once, then the guest creates the password (and an e-mail to recover it).
export function PasswordSetupForm({ initialIdentifier, onBack }: PasswordSetupFormProps): ReactNode {
  const { setupPassword } = useGuest();
  const isEmailIdentifier = initialIdentifier.includes('@');
  const [phone, setPhone] = useState(isEmailIdentifier ? '' : maskPhone(initialIdentifier));
  const [cpf, setCpf] = useState('');
  const [email, setEmail] = useState(isEmailIdentifier ? initialIdentifier : '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLinkOpen, setIsLinkOpen] = useState(false);

  function findProblem(): string | undefined {
    if (!isCompletePhone(phone)) return t('common.validation.phone');
    if (!isValidCpf(cpf)) return t('common.validation.cpf');
    if (!EMAIL_PATTERN.test(email.trim())) return t('common.validation.email');
    if (password.length < PASSWORD_MINIMUM_LENGTH) return t('common.validation.passwordLength', { minimum: PASSWORD_MINIMUM_LENGTH });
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

  const form = (
    <form className="login-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <h2 className="auth-subtitle">{t('account.setup.title')}</h2>
      <p className="auth-lead">{t('account.setup.lead')}</p>
      <PortalField id="setup-phone" label={t('common.phone')} icon="phone" error={undefined}>
        <input id="setup-phone" type="tel" inputMode="tel" autoComplete="tel-national" required value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} />
      </PortalField>
      <PortalField id="setup-cpf" label={t('common.cpf')} icon="receipt" error={undefined}>
        <input id="setup-cpf" type="text" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" required value={cpf} onChange={(event) => setCpf(maskCpf(event.target.value))} />
      </PortalField>
      <PortalField id="setup-email" label={t('common.email')} icon="mail" hint={t('account.setup.emailHint')} error={undefined}>
        <input id="setup-email" type="email" inputMode="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
      </PortalField>
      <PortalField id="setup-password" label={t('common.newPassword')} icon="lock" error={undefined}>
        <PasswordInput id="setup-password" value={password} onChange={setPassword} autoComplete="new-password" shouldShowStrength />
      </PortalField>
      {error !== undefined && <p className="empty-note" role="alert"><Icon name="x-circle" />{error}</p>}
      <button id="setup-submit" type="submit" className="btn btn-primary" disabled={isSubmitting}>
        <Icon name="check" />{isSubmitting ? t('common.saving') : t('account.setup.submit')}
      </button>
      <button type="button" className="btn btn-ghost btn-small" onClick={onBack}><Icon name="arrow-left" /><span>{t('common.back')}</span></button>
    </form>
  );
  return (
    <>
      {form}
      <div className="auth-alternative">
        <p className="auth-lead">{t('account.newLink.offer')}</p>
        {isLinkOpen ? <NewPasswordLinkForm initialIdentifier={initialIdentifier} isCompact /> : (
          <button id="setup-link-open" type="button" className="btn btn-ghost btn-small" onClick={() => setIsLinkOpen(true)}><Icon name="mail" /><span>{t('account.newLink.offerButton')}</span></button>
        )}
      </div>
    </>
  );
}
