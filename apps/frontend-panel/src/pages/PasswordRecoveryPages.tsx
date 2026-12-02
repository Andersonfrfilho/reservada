// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ForgotPasswordScreen, ResetPasswordScreen, UserProvider } from '@adatechnology/user-ui';

import { useAuth } from '@/auth/AuthContext';
import { confirmEmailChange } from '@/api/staffAccountApi';
import { createPanelUserApi } from '@/auth/panelUserApi';
import { useTenantBrand } from '@/brand/TenantBrandContext';
import { AdaFooter } from '@/ui/AdaFooter';
import { BrandImage } from '@/ui/BrandImage';

import '@/styles/login.css';

const LABELS = {
  forgotPasswordTitle: 'Esqueci minha senha',
  forgotPasswordRequestedMessage: 'Se existir uma conta com esse e-mail, enviamos o link para criar uma nova senha.',
  forgotPasswordGenericError: 'Não foi possível enviar agora. Tente de novo em instantes.',
  resetPasswordTitle: 'Criar nova senha',
  resetPasswordGenericError: 'Este link não vale mais. Peça um novo.',
} as const;

function RecoveryLayout({ children }: { readonly children: ReactNode }): ReactNode {
  const { signIn } = useAuth();
  const api = useMemo(() => createPanelUserApi(signIn), [signIn]);
  return (
    <div className="login-page">
      <main className="login-card"><UserProvider api={api} config={{ autoFetchProfile: false }}>{children}</UserProvider></main>
      <AdaFooter />
    </div>
  );
}

export function ForgotPasswordPage(): ReactNode {
  const navigate = useNavigate();
  const { name } = useTenantBrand();
  return (
    <RecoveryLayout>
      <ForgotPasswordScreen labels={LABELS} header={<BrandImage variant="logo" alt={name} height={150} />} onBackToSignIn={() => navigate('/login')} />
    </RecoveryLayout>
  );
}

export function ResetPasswordPage(): ReactNode {
  const navigate = useNavigate();
  const { name } = useTenantBrand();
  const [parameters] = useSearchParams();
  return (
    <RecoveryLayout>
      <ResetPasswordScreen token={parameters.get('token') ?? ''} labels={LABELS} header={<BrandImage variant="logo" alt={name} height={150} />} onBackToSignIn={() => navigate('/login')} />
    </RecoveryLayout>
  );
}

// The link sent to the NEW address when someone changes their own e-mail: opening it switches the e-mail of the access.
export function ConfirmEmailPage(): ReactNode {
  const [parameters] = useSearchParams();
  const { name } = useTenantBrand();
  const token = parameters.get('token') ?? '';
  const [state, setState] = useState<'working' | 'done' | 'failed'>(token ? 'working' : 'failed');
  useEffect(() => {
    if (!token) return;
    confirmEmailChange(token).then(() => setState('done')).catch(() => setState('failed'));
  }, [token]);
  return (
    <div className="login-page">
      <main className="login-card">
        <BrandImage variant="logo" alt={name} height={150} />
        {state === 'working' ? <p role="status">Confirmando seu novo e-mail…</p> : null}
        {state === 'done' ? <p role="status">E-mail confirmado. Entre com o endereço novo.</p> : null}
        {state === 'failed' ? <p role="alert">Este link não vale mais. Peça um novo em Meu perfil.</p> : null}
        <Link className="btn btn-primary" to="/login">Ir para o login</Link>
      </main>
      <AdaFooter />
    </div>
  );
}
