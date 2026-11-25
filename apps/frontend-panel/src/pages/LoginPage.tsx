// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';

import { ApiError } from '@/api/http';
import { useAuth } from '@/auth/AuthContext';
import { AdaFooter } from '@/ui/AdaFooter';
import { Field } from '@/ui/Field';

import '@/styles/login.css';

function describeLoginError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Não foi possível entrar. Verifique sua conexão e tente de novo.';
  if (error.code === 'INVALID_CREDENTIALS') return 'E-mail ou senha incorretos.';
  if (error.code === 'ACCOUNT_LOCKED') {
    const minutes = Number(error.details?.minutesRemaining ?? 15);
    return `Muitas tentativas. Conta bloqueada por mais ${minutes} minuto${minutes === 1 ? '' : 's'}.`;
  }
  if (error.code === 'ACCOUNT_INACTIVE') return 'Este usuário está desativado. Fale com o dono do sítio.';
  if (error.code === 'RATE_LIMITED') return 'Muitas tentativas seguidas. Aguarde um pouco e tente de novo.';
  return error.message;
}

export function LoginPage(): ReactNode {
  const { staff, signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (staff) return <Navigate to="/" replace />;

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(undefined);
    setIsSubmitting(true);
    try {
      await signIn({ email: email.trim(), password });
    } catch (caught) {
      setError(describeLoginError(caught));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="login-page">
      <main className="login-card">
        <img src="/painel/assets/logo-veinha.svg" alt="Sítio da Véinha" height="64" />
        <h1>Painel de atendimento</h1>
        <p>Entre para cuidar das conversas, reservas e pedidos.</p>
        <form onSubmit={(event) => void handleSubmit(event)} noValidate>
          <Field label="E-mail">
            {(props) => <input {...props} type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />}
          </Field>
          <Field label="Senha">
            {(props) => <input {...props} type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />}
          </Field>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <button type="submit" className="btn btn-primary btn-block" disabled={isSubmitting || !email || !password}>
            {isSubmitting ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
      </main>
      <AdaFooter />
    </div>
  );
}
