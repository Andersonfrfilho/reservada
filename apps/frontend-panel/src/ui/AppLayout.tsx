// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { Fragment, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';

import { useAuth } from '@/auth/AuthContext';
import { ROLE_LABEL } from '@/lib/labels';
import { NotificationCenter } from '@/notification/NotificationCenter';

import { AdaFooter } from './AdaFooter';
import { BrandImage } from './BrandImage';
import { Icon, type IconName } from './Icon';
import { OwnAvatar } from './OwnAvatar';
import { LoadingState } from './StateViews';

type NavEntry = { to: string; label: string; icon: IconName; permission: string; group?: string };

const WHATSAPP_GROUP = 'WhatsApp';

// Shell markup follows the panel approved.
const NAV_ENTRIES: NavEntry[] = [
  { to: '/conversas', label: 'Conversas', icon: 'chat', permission: 'conversations:manage', group: WHATSAPP_GROUP },
  { to: '/documentos', label: 'Documentos', icon: 'file', permission: 'conversations:manage', group: WHATSAPP_GROUP },
  { to: '/whatsapp/respostas', label: 'Respostas rápidas', icon: 'zap', permission: 'conversations:manage', group: WHATSAPP_GROUP },
  { to: '/whatsapp/conexao', label: 'Conexão', icon: 'plug', permission: 'bot:manage', group: WHATSAPP_GROUP },
  { to: '/clientes', label: 'Clientes', icon: 'contact', permission: 'customers:read' },
  { to: '/reservas', label: 'Reservas', icon: 'list', permission: 'reservations:manage' },
  { to: '/pedidos', label: 'Pedidos', icon: 'bag', permission: 'orders:manage' },
  { to: '/cardapio', label: 'Cardápio e pacotes', icon: 'box', permission: 'catalog:manage' },
  { to: '/novidades', label: 'Novidades', icon: 'news', permission: 'content:manage' },
  { to: '/robo', label: 'Robô', icon: 'bot', permission: 'bot:manage' },
  { to: '/empresa', label: 'Empresa', icon: 'contact', permission: 'settings:manage' },
  { to: '/site', label: 'Site', icon: 'globe', permission: 'settings:manage' },
  { to: '/usuarios', label: 'Usuários', icon: 'users', permission: 'staff:manage' },
  { to: '/atividade', label: 'Atividade', icon: 'activity', permission: 'audit:read' },
];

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
        <div className="sidebar-brand"><BrandImage variant="light" className="sidebar-logo" alt="" /><span>{staff.tenant.name}</span></div>
        <nav className="sidebar-nav" aria-label="Principal">
          {entries.map((entry, index) => (
            <Fragment key={entry.to}>
              {entry.group && entry.group !== entries[index - 1]?.group ? <span className="sidebar-group">{entry.group}</span> : null}
              <NavLink to={entry.to}><Icon name={entry.icon} /><span>{entry.label}</span></NavLink>
            </Fragment>
          ))}
        </nav>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <div className="topbar-title">
            <span className="topbar-place"><BrandImage variant="mark" className="tenant-mark" alt="" />{staff.tenant.name}</span>
            <h1>{current?.label ?? 'Painel'}</h1>
          </div>
          <div className="user">
            <span className="user-name" title={ROLE_LABEL[staff.role]}>{firstName}</span>
            <OwnAvatar name={staff.name} />
            <button type="button" className="user-signout" onClick={() => void signOut()} aria-label="Sair" title="Sair"><Icon name="out" /></button>
          </div>
        </header>
        <main className={isConversations ? 'view-area is-conversations' : 'view-area'} ref={viewAreaRef} tabIndex={-1}>
          <section className="view"><Suspense fallback={<LoadingState />}><Outlet /></Suspense></section>
          <footer className="app-footer"><AdaFooter /></footer>
        </main>
            <NotificationCenter />
      </div>
    </div>
  );
}
