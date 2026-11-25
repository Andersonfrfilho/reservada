// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { AuthTabs } from '../components/AuthTabs';
import { PageHero } from '../components/PageHero';
import { ReservationList } from '../components/ReservationList';
import { useGuest } from '../context/GuestContext';

export function AccountPage(): ReactNode {
  const { guest, isChecking, logout } = useGuest();
  const [logoutError, setLogoutError] = useState<string | undefined>(undefined);

  async function handleLogoutClick(): Promise<void> {
    try {
      await logout();
    } catch (error: unknown) {
      setLogoutError(describeError(error));
    }
  }

  return (
    <>
      <PageHero
        isCompact
        eyebrow="Área do hóspede"
        title={guest === undefined ? 'Minha conta' : `Olá, ${guest.name.split(' ')[0] ?? guest.name}`}
        lead="Acompanhe aqui o andamento dos seus pedidos de reserva."
      />
      <div className="container">
        {isChecking && <p className="state-message" role="status">Verificando sua sessão…</p>}
        {!isChecking && guest === undefined && <AuthTabs />}
        {!isChecking && guest !== undefined && (
          <section className="card" aria-labelledby="my-reservations">
            <div className="section-head">
              <h2 id="my-reservations">Minhas reservas</h2>
              <button type="button" className="btn btn-ghost" onClick={() => void handleLogoutClick()}>Sair</button>
            </div>
            <p className="form-intro">Só consulta: para alterar ou cancelar um pedido, fale com nossa equipe pelo WhatsApp.</p>
            {logoutError !== undefined && <p className="notice notice-error" role="alert">{logoutError}</p>}
            <ReservationList />
          </section>
        )}
      </div>
    </>
  );
}
