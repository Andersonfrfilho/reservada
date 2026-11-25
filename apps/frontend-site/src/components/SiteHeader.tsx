// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';

import { useGuest } from '../context/GuestContext';
import { CLIENT_NAME } from '../lib/constants';

export function SiteHeader(): ReactNode {
  const { guest } = useGuest();
  const search = window.location.search;
  return (
    <header className="site-header">
      <NavLink className="brand" to={{ pathname: '/', search }} aria-label={`${CLIENT_NAME}, pedido de reserva`}>
        <img src={`${import.meta.env.BASE_URL}logo-veinha-mark.svg`} alt="" width="40" height="42" />
        <span>{CLIENT_NAME}</span>
      </NavLink>
      <nav aria-label="Principal">
        <NavLink to={{ pathname: '/', search }} end>
          Pedir reserva
        </NavLink>
        <NavLink to={{ pathname: '/conta', search }}>{guest === undefined ? 'Minha conta' : 'Minhas reservas'}</NavLink>
      </nav>
    </header>
  );
}
