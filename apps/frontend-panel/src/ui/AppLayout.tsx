// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { Suspense, useEffect, useRef, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';

import { useAuth } from '@/auth/AuthContext';
import { ROLE_LABEL } from '@/lib/labels';

import { AdaFooter } from './AdaFooter';
import { Icon, type IconName } from './Icon';
import { LoadingState } from './StateViews';

type NavEntry = { to: string; label: string; icon: IconName; permission: string };

// Shell markup follows the panel approved by the client (docs/preview/painel.html).
const NAV_ENTRIES: NavEntry[] = [
  { to: '/conversas', label: 'Conversas', icon: 'chat', permission: 'conversations:manage' },
  { to: '/reservas', label: 'Reservas', icon: 'list', permission: 'reservations:manage' },
  { to: '/pedidos', label: 'Pedidos', icon: 'bag', permission: 'orders:manage' },
  { to: '/cardapio', label: 'Cardápio e pacotes', icon: 'box', permission: 'catalog:manage' },
  { to: '/novidades', label: 'Novidades', icon: 'news', permission: 'content:manage' },
  { to: '/robo', label: 'Robô', icon: 'bot', permission: 'bot:manage' },
  { to: '/horario', label: 'Horário', icon: 'clock', permission: 'settings:manage' },
  { to: '/site', label: 'Site', icon: 'globe', permission: 'settings:manage' },
  { to: '/usuarios', label: 'Usuários', icon: 'users', permission: 'staff:manage' },
  { to: '/atividade', label: 'Atividade', icon: 'activity', permission: 'audit:read' },
];

const TENANT_NAME = 'Sítio da Véinha';

export function AppLayout(): ReactNode {
  const { staff, can, signOut } = useAuth();
  const location = useLocation();
  const viewAreaRef = useRef<HTMLElement>(null);

  useEffect(() => { viewAreaRef.current?.scrollTo({ top: 0 }); }, [location.pathname]);

  if (!staff) return null;
  const entries = NAV_ENTRIES.filter((entry) => can(entry.permission));
  const current = NAV_ENTRIES.find((entry) => location.pathname.startsWith(entry.to));
  const firstName = staff.name.split(' ')[0] ?? staff.name;
  const isConversations = location.pathname.startsWith('/conversas');

  return (
    <div className="app">
      <aside className="sidebar on-dark">
        <div className="sidebar-brand"><span className="brand-mark" aria-hidden="true">R</span><span>Reservada</span></div>
        <nav className="sidebar-nav" aria-label="Principal">
          {entries.map((entry) => (
            <NavLink key={entry.to} to={entry.to}><Icon name={entry.icon} /><span>{entry.label}</span></NavLink>
          ))}
        </nav>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <div className="topbar-title">
            <span className="topbar-place"><img className="tenant-mark" src="/painel/assets/logo-veinha-mark.svg" alt="" width="22" height="23" />{TENANT_NAME}</span>
            <h1>{current?.label ?? 'Painel'}</h1>
          </div>
          <div className="user">
            <span className="user-name" title={ROLE_LABEL[staff.role]}>{firstName}</span>
            <span className="user-avatar" role="img" aria-label={`Avatar de ${firstName}`}>{firstName.charAt(0).toUpperCase()}</span>
            <button type="button" className="user-signout" onClick={() => void signOut()} aria-label="Sair" title="Sair"><Icon name="out" /></button>
          </div>
        </header>
        <main className={isConversations ? 'view-area is-conversations' : 'view-area'} ref={viewAreaRef} tabIndex={-1}>
          <section className="view"><Suspense fallback={<LoadingState />}><Outlet /></Suspense></section>
          <footer className="app-footer"><AdaFooter /></footer>
        </main>
      </div>
    </div>
  );
}
