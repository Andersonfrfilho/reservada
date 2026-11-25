// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { PageHero } from '../components/PageHero';
import { ReservationForm } from '../components/ReservationForm';
import { useSite } from '../context/SiteContext';

export function ReservationPage(): ReactNode {
  const state = useSite();
  return (
    <>
      <PageHero
        eyebrow="Ibiraci · Minas Gerais"
        title="Venha viver o Sítio da Véinha"
        lead="Hospedagem, eventos e restaurante no coração da roça. Faça seu pedido de reserva em poucos minutos."
      />
      <div className="container">
        {state.status === 'loading' && <p className="state-message" role="status">Carregando o formulário…</p>}
        {state.status === 'error' && (
          <div className="card state-card" role="alert">
            <h2>Não conseguimos carregar o formulário</h2>
            <p>{state.message}</p>
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Tentar de novo</button>
          </div>
        )}
        {state.status === 'ready' && <ReservationForm site={state.site} />}
      </div>
    </>
  );
}
