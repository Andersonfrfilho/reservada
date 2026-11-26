// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { AuthTabs } from '../components/AuthTabs';
import { useGuest } from '../context/GuestContext';
import { AccountBookings } from '../showcase/components/AccountBookings';
import { AdaAttribution } from '../showcase/components/AdaAttribution';
import { Icon } from '../showcase/components/Icon';

// docs/preview/conta.html: own header, login card, then the guest's bookings. Pacote A has no chat tab nor profile editing.
export function AccountPage(): ReactNode {
  const { guest, isChecking, logout } = useGuest();
  useEffect(() => {
    document.title = 'Minha conta — Sítio da Véinha';
  }, []);
  return (
    <div className="showcase account-page js-motion">
      <header className="account-header">
        <Link className="account-brand" to="/" aria-label="Voltar ao site do Sítio da Véinha">
          <img src={`${import.meta.env.BASE_URL}logo-veinha-mark.svg`} alt="" width="40" height="42" /><span>Sítio da Véinha</span>
        </Link>
        {guest !== undefined && (
          <button type="button" className="btn btn-ghost btn-small" onClick={() => void logout()}><Icon name="log-out" /><span>Sair</span></button>
        )}
      </header>
      <main className="account-main" id="accountMain">
        {isChecking && <p className="showcase-state" role="status">Verificando sua sessão…</p>}
        {!isChecking && guest === undefined && (
          <section className="login-card" aria-labelledby="loginTitle">
            <img className="login-logo" src={`${import.meta.env.BASE_URL}logo-veinha.svg`} alt="Logotipo do Sítio da Véinha" width="96" height="156" />
            <h1 id="loginTitle">Área do hóspede</h1>
            <AuthTabs />
          </section>
        )}
        {!isChecking && guest !== undefined && (
          <section className="dashboard">
            <div className="welcome">
              <span className="avatar" aria-hidden="true"><Icon name="user" /></span>
              <div><p>Olá,</p><h1>{guest.name.split(' ')[0] ?? guest.name}</h1></div>
            </div>
            <AccountBookings />
          </section>
        )}
      </main>
      <footer className="site-footer"><AdaAttribution /></footer>
    </div>
  );
}
