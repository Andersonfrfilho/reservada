// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { LoginForm } from './LoginForm';
import { RegisterForm } from './RegisterForm';

type AuthMode = 'login' | 'register';

export function AuthTabs(): ReactNode {
  const [mode, setMode] = useState<AuthMode>('login');
  return (
    <section className="card auth-card" aria-label="Acesso à conta">
      <div className="segmented" role="tablist" aria-label="Entrar ou criar conta">
        <button type="button" role="tab" id="tab-login" aria-selected={mode === 'login'} aria-controls="panel-auth" className={mode === 'login' ? 'segment is-active' : 'segment'} onClick={() => setMode('login')}>
          Entrar
        </button>
        <button type="button" role="tab" id="tab-register" aria-selected={mode === 'register'} aria-controls="panel-auth" className={mode === 'register' ? 'segment is-active' : 'segment'} onClick={() => setMode('register')}>
          Criar conta
        </button>
      </div>
      <div id="panel-auth" role="tabpanel" aria-labelledby={mode === 'login' ? 'tab-login' : 'tab-register'}>
        {mode === 'login' ? <LoginForm /> : <RegisterForm />}
      </div>
    </section>
  );
}
