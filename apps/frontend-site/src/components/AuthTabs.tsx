// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

import { t } from '../i18n/messages';
import { isPasswordSetupRequested, peekAccountHint } from '../lib/claimToken';
import { Icon } from '../showcase/components/Icon';
import { ForgotPasswordForm } from './ForgotPasswordForm';
import { LoginForm } from './LoginForm';
import { PasswordSetupForm } from './PasswordSetupForm';
import { RegisterForm } from './RegisterForm';

type AuthMode = 'login' | 'register' | 'forgot' | 'setup';

export function AuthTabs(): ReactNode {
  // The e-mail link says whether its address already has an account: sign-up opens with the address filled in, otherwise login.
  const [hint] = useState(peekAccountHint);
  const { search } = useLocation();
  const [mode, setMode] = useState<AuthMode>(() => (isPasswordSetupRequested(search) ? 'setup' : hint.mode ?? 'login'));
  const [setupIdentifier, setSetupIdentifier] = useState('');
  const hasTabs = mode === 'login' || mode === 'register';

  function handlePasswordSetupRequired(identifier: string): void {
    setSetupIdentifier(identifier.includes('@') ? '' : identifier);
    setMode('setup');
  }

  return (
    <div className="auth-box" aria-label={t('account.auth.ariaLabel')}>
      {hasTabs && (
        <div className="tabs auth-tabs" role="tablist" aria-label={t('account.auth.tabsLabel')}>
          <button type="button" role="tab" id="tab-login" aria-selected={mode === 'login'} aria-controls="panel-auth" onClick={() => setMode('login')}>
            <Icon name="log-in" /><span>{t('account.auth.login')}</span>
          </button>
          <button type="button" role="tab" id="tab-register" aria-selected={mode === 'register'} aria-controls="panel-auth" onClick={() => setMode('register')}>
            <Icon name="user" /><span>{t('account.auth.register')}</span>
          </button>
        </div>
      )}
      <div id="panel-auth" role={hasTabs ? 'tabpanel' : undefined} aria-labelledby={mode === 'login' ? 'tab-login' : mode === 'register' ? 'tab-register' : undefined}>
        {mode === 'login' && <LoginForm onForgotPassword={() => setMode('forgot')} onPasswordSetupRequired={handlePasswordSetupRequired} />}
        {mode === 'register' && <RegisterForm initialEmail={hint.email} />}
        {mode === 'forgot' && <ForgotPasswordForm onBack={() => setMode('login')} />}
        {mode === 'setup' && <PasswordSetupForm initialIdentifier={setupIdentifier} onBack={() => setMode('login')} />}
      </div>
    </div>
  );
}
