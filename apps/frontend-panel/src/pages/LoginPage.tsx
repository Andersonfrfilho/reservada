// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useMemo, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { SignInScreen, UserProvider } from '@adatechnology/user-ui';

import { useAuth } from '@/auth/AuthContext';
import { useTenantBrand } from '@/brand/TenantBrandContext';
import { createPanelUserApi } from '@/auth/panelUserApi';
import { AdaFooter } from '@/ui/AdaFooter';
import { BrandImage } from '@/ui/BrandImage';

import '@/styles/login.css';

const LOGIN_LABELS = { signInTitle: 'Painel de atendimento', signInGenericError: 'E-mail ou senha incorretos.' } as const;

export function LoginPage(): ReactNode {
  const { staff, signIn } = useAuth();
  const { name: brandName } = useTenantBrand();
  const navigate = useNavigate();
  const api = useMemo(() => createPanelUserApi(signIn), [signIn]);

  if (staff) return <Navigate to="/" replace />;

  return (
    <div className="login-page">
      <main className="login-card">
        <UserProvider api={api} config={{ autoFetchProfile: false }}>
          <SignInScreen
            showRememberMe
            onForgotPassword={() => navigate('/esqueci-senha')}
            labels={LOGIN_LABELS}
            header={<BrandImage variant="logo" alt={brandName} height={150} />}
            footer={<p>Entre para cuidar das conversas, reservas e pedidos.</p>}
          />
        </UserProvider>
      </main>
      <AdaFooter />
    </div>
  );
}
