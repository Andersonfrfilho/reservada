// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { Icon } from '../showcase/components/Icon';
import { LoginForm } from './LoginForm';
import { RegisterForm } from './RegisterForm';

type AuthMode = 'login' | 'register';

export function AuthTabs(): ReactNode {
  const [mode, setMode] = useState<AuthMode>('login');
  return (
    <div className="auth-box" aria-label="Acesso à conta">
      <div className="tabs auth-tabs" role="tablist" aria-label="Entrar ou criar conta">
        <button type="button" role="tab" id="tab-login" aria-selected={mode === 'login'} aria-controls="panel-auth" onClick={() => setMode('login')}>
          <Icon name="log-in" /><span>Entrar</span>
        </button>
        <button type="button" role="tab" id="tab-register" aria-selected={mode === 'register'} aria-controls="panel-auth" onClick={() => setMode('register')}>
          <Icon name="user" /><span>Criar conta</span>
        </button>
      </div>
      <div id="panel-auth" role="tabpanel" aria-labelledby={mode === 'login' ? 'tab-login' : 'tab-register'}>
        {mode === 'login' ? <LoginForm /> : <RegisterForm />}
      </div>
    </div>
  );
}
