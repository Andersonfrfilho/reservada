// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';

import { useAuth } from '@/auth/AuthContext';
import { ROLE_LABEL } from '@/lib/labels';

import { AdaFooter } from './AdaFooter';
import { Icon, type IconName } from './Icon';
import { LoadingState } from './StateViews';

type NavEntry = { to: string; label: string; icon: IconName; permission: string; requiresSimulator?: boolean };

const NAV_ENTRIES: NavEntry[] = [
  { to: '/conversas', label: 'Conversas', icon: 'chat', permission: 'conversations:manage' },
  { to: '/simulador', label: 'Simulador', icon: 'phone', permission: 'simulator:use', requiresSimulator: true },
  { to: '/reservas', label: 'Reservas', icon: 'calendar', permission: 'reservations:manage' },
  { to: '/pedidos', label: 'Pedidos', icon: 'bag', permission: 'orders:manage' },
  { to: '/cardapio', label: 'Cardápio', icon: 'menu', permission: 'catalog:read' },
  { to: '/pacotes', label: 'Pacotes', icon: 'box', permission: 'catalog:read' },
  { to: '/robo', label: 'Robô', icon: 'bot', permission: 'bot:manage' },
  { to: '/horario', label: 'Horário', icon: 'clock', permission: 'settings:manage' },
  { to: '/site', label: 'Site', icon: 'globe', permission: 'settings:manage' },
  { to: '/usuarios', label: 'Usuários', icon: 'users', permission: 'staff:manage' },
  { to: '/atividade', label: 'Atividade', icon: 'list', permission: 'audit:read' },
];

export function AppLayout(): ReactNode {
  const { staff, can, signOut } = useAuth();
  const location = useLocation();
  const [isNavOpen, setIsNavOpen] = useState(false);

  useEffect(() => { setIsNavOpen(false); }, [location.pathname]);

  if (!staff) return null;
  const entries = NAV_ENTRIES.filter((entry) => can(entry.permission) && (!entry.requiresSimulator || staff.isSimulatorEnabled));
  const isFullBleed = location.pathname.startsWith('/conversas') || location.pathname.startsWith('/simulador');

  return (
    <div className="app-shell">
      <header className="mobile-bar">
        <button type="button" className="icon-btn" onClick={() => setIsNavOpen(true)} aria-label="Abrir menu" aria-expanded={isNavOpen}><Icon name="menu" /></button>
        <img src="/painel/assets/logo-veinha-light.svg" alt="Sítio da Véinha" height="30" />
      </header>
      {isNavOpen ? <button type="button" className="nav-scrim" aria-label="Fechar menu" onClick={() => setIsNavOpen(false)} /> : null}
      <aside className={isNavOpen ? 'sidebar is-open' : 'sidebar'}>
        <div className="sidebar-brand"><img src="/painel/assets/logo-veinha-light.svg" alt="Sítio da Véinha" height="34" /></div>
        <nav aria-label="Principal" className="sidebar-nav">
          {entries.map((entry) => (
            <NavLink key={entry.to} to={entry.to} className={({ isActive }) => (isActive ? 'nav-link is-active' : 'nav-link')}>
              <Icon name={entry.icon} /> {entry.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-user">
          <strong>{staff.name}</strong>
          <small>{ROLE_LABEL[staff.role]}</small>
          <button type="button" className="btn btn-ghost-light" onClick={() => void signOut()}><Icon name="out" /> Sair</button>
        </div>
      </aside>
      <div className="app-main">
        <main className={isFullBleed ? 'app-content is-full' : 'app-content'}><Suspense fallback={<LoadingState />}><Outlet /></Suspense></main>
        <div className="app-footer"><AdaFooter /></div>
      </div>
    </div>
  );
}
