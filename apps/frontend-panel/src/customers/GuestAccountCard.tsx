// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { fetchGuestAccount, recoverGuestAccount } from '@/api/guestAccountApi';
import { useResource } from '@/hooks/useResource';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Field, Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

import { describeRecoveryError } from './guestAccountErrors';

type GuestAccountCardProps = { readonly customerId: string; readonly canWrite: boolean };

// The team sees the state of the site account, never the e-mail or the phone: identity is checked off-line with the masked CPF and the reservation codes.
export function GuestAccountCard({ customerId, canWrite }: GuestAccountCardProps): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const account = useResource(() => fetchGuestAccount(customerId), [customerId]);
  const [email, setEmail] = useState('');
  const [isIdentityChecked, setIsIdentityChecked] = useState(false);
  const [emailError, setEmailError] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [isRunning, setIsRunning] = useState(false);
  const view = account.data;
  if (!view) return null;

  async function run(input: { readonly email?: string; readonly unlock?: true }, doneMessage: string): Promise<void> {
    setIsRunning(true);
    setError(undefined);
    setEmailError(undefined);
    try {
      await recoverGuestAccount(customerId, input);
      toast.success(doneMessage);
      setEmail('');
      setIsIdentityChecked(false);
      account.reload();
    } catch (caught) {
      const problem = describeRecoveryError(caught);
      if (problem.field === 'email') setEmailError(problem.message);
      else setError(problem.message);
    } finally {
      setIsRunning(false);
    }
  }

  async function handleSwap(): Promise<void> {
    const isConfirmed = await confirm({
      title: 'Trocar o e-mail da conta?', confirmLabel: 'Trocar e enviar link', isDestructive: false,
      message: 'As sessões abertas dessa conta serão encerradas e o link para criar uma nova senha vai para o endereço novo, nunca para o antigo.',
    });
    if (isConfirmed) await run({ email: email.trim() }, 'E-mail trocado e link de senha enviado.');
  }

  return (
    <section className="card guest-account-card" aria-labelledby="guest-account-title">
      <h2 id="guest-account-title">Conta do site</h2>
      <p className="guest-account-chips">
        <Chip tone={view.isEmailVerified ? 'green' : 'amber'}>{view.isEmailVerified ? 'E-mail confirmado' : 'E-mail não confirmado'}</Chip>
        <Chip tone={view.isPhoneVerified ? 'green' : 'amber'}>{view.isPhoneVerified ? 'Telefone verificado' : 'Telefone não verificado'}</Chip>
        {view.isLocked ? <Chip tone="red">Bloqueada por tentativas de entrada</Chip> : null}
      </p>
      <dl className="guest-account-facts">
        <div><dt>CPF</dt><dd>{view.maskedCpf ?? '—'}</dd></div>
        <div><dt>Reservas</dt><dd>{view.reservationCodes.length > 0 ? view.reservationCodes.join(', ') : '—'}</dd></div>
      </dl>
      {canWrite ? (
        <div className="guest-account-actions">
          <p className="hint">Perdeu o e-mail e o telefone? Confira a identidade por fora (CPF e códigos das reservas) antes de trocar o e-mail.</p>
          <Toggle label="Conferi a identidade da pessoa fora do sistema" isChecked={isIdentityChecked} onChange={setIsIdentityChecked} isDisabled={isRunning} />
          <Field label="Novo e-mail da conta" error={emailError}>
            {(props) => <input {...props} type="email" inputMode="email" maxLength={200} autoComplete="off" spellCheck={false} value={email} onChange={(event) => { setEmail(event.target.value); setEmailError(undefined); }} />}
          </Field>
          {error ? <p role="alert" className="field-error">{error}</p> : null}
          <div className="company-actions">
            <button type="button" className="btn btn-primary" aria-busy={isRunning} disabled={isRunning || !isIdentityChecked || email.trim() === ''} onClick={() => void handleSwap()}><Icon name="contact" />Trocar e-mail e enviar link de senha</button>
            {view.isLocked ? <button type="button" className="btn btn-secondary" disabled={isRunning} onClick={() => void run({ unlock: true }, 'Conta destravada.')}><Icon name="alert" />Destravar conta</button> : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
