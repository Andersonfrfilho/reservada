// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useMemo, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ForgotPasswordScreen, ResetPasswordScreen, UserProvider } from '@adatechnology/user-ui';

import { useAuth } from '@/auth/AuthContext';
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
