// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ChangeEmailForm, ChangePasswordWithCurrentForm, ChangePhoneForm } from '@adatechnology/user-ui';

import { changeOwnPassword, changeOwnPhone, getOwnAccount, requestOwnEmailChange, type OwnAccount } from '@/api/staffAccountApi';
import { PANEL_ACCOUNT_CONTROLS } from '@/ui/AccountControls';
import { Chip } from '@/ui/Chip';
import { GoogleCalendarSection } from '@/pages/profile/GoogleCalendarSection';
import { PageHeader } from '@/ui/PageHeader';
import { ErrorState, LoadingState } from '@/ui/StateViews';

import '@/styles/profile.css';

const LABELS = {
  changePasswordDone: 'Senha trocada. Os outros aparelhos precisam entrar de novo.',
  changeEmailSent: 'Enviamos um link ao novo endereço. O e-mail atual continua valendo até você abri-lo.',
  changePhoneSubmit: 'Salvar telefone',
} as const;

function Section({ title, hint, children }: { readonly title: string; readonly hint: string; readonly children: ReactNode }): ReactNode {
  return (
    <section className="profile-section">
      <h2>{title}</h2>
      <p className="muted">{hint}</p>
      <div className="sdk-panel">{children}</div>
    </section>
  );
}

// Own access: the account forms of the user SDK over `/v1/me/*`; each change asks for the current password.
export function ProfilePage(): ReactNode {
  const [account, setAccount] = useState<OwnAccount>();
  const [loadError, setLoadError] = useState<string>();
  const load = useCallback((): void => {
    getOwnAccount().then(setAccount).catch((caught: unknown) => setLoadError(caught instanceof Error ? caught.message : 'Não foi possível carregar'));
  }, []);
  useEffect(load, [load]);

  async function handlePhone(params: { readonly currentPassword: string; readonly phone: string }): Promise<void> {
    await changeOwnPhone(params);
    load();
  }

  if (loadError && !account) return <ErrorState message={loadError} onRetry={() => { setLoadError(undefined); load(); }} />;
  if (!account) return <LoadingState />;
  return (
    <>
      <PageHeader title="Meu perfil" subtitle="Seu acesso ao painel: senha, e-mail e telefone. Cada troca pede a senha atual." />
      <div className="profile-grid">
        <Section title="Senha" hint="As outras sessões abertas são encerradas; esta continua.">
          <ChangePasswordWithCurrentForm onSubmit={changeOwnPassword} labels={LABELS} controls={PANEL_ACCOUNT_CONTROLS} />
        </Section>
        <Section title="E-mail" hint="O link de confirmação vai para o endereço novo.">
          <p className="profile-current"><span>{account.email}</span><Chip tone={account.isEmailVerified ? 'green' : 'amber'}>{account.isEmailVerified ? 'Confirmado' : 'Não confirmado'}</Chip></p>
          <ChangeEmailForm onSubmit={requestOwnEmailChange} labels={LABELS} controls={PANEL_ACCOUNT_CONTROLS} />
        </Section>
        <Section title="Telefone" hint="Celular com DDD, para o contato da equipe.">
          <p className="profile-current"><span>{account.phone ?? 'Nenhum telefone cadastrado'}</span></p>
          <ChangePhoneForm onSubmit={handlePhone} labels={LABELS} controls={PANEL_ACCOUNT_CONTROLS} />
        </Section>
        <GoogleCalendarSection />
      </div>
    </>
  );
}
