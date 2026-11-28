// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { Suspense, useEffect, useRef, type ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';

import { useAuth } from '@/auth/AuthContext';
import { ROLE_LABEL } from '@/lib/labels';
import { NotificationCenter } from '@/notification/NotificationCenter';

import { AdaFooter } from './AdaFooter';
import { AppNavigation } from './AppNavigation';
import { BrandImage } from './BrandImage';
import { Icon } from './Icon';
import { findNavEntry } from './navigation';
import { OwnAvatar } from './OwnAvatar';
import { LoadingState } from './StateViews';

export function AppLayout(): ReactNode {
  const { staff, signOut } = useAuth();
  const location = useLocation();
  const viewAreaRef = useRef<HTMLElement>(null);

  useEffect(() => { viewAreaRef.current?.scrollTo({ top: 0 }); }, [location.pathname]);

  if (!staff) return null;
  const current = findNavEntry(location.pathname);
  const firstName = staff.name.split(' ')[0] ?? staff.name;
  const isConversations = location.pathname.startsWith('/conversas');

  return (
    <div className="app">
      <aside className="sidebar on-dark">
        <div className="sidebar-brand"><BrandImage variant="light" className="sidebar-logo" alt="" /><span>{staff.tenant.name}</span></div>
        <AppNavigation />
      </aside>
      <div className="app-main">
        <header className="topbar">
          <div className="topbar-title">
            <span className="topbar-place"><BrandImage variant="mark" className="tenant-mark" alt="" />{staff.tenant.name}</span>
            <h1>{current?.label ?? (location.pathname === '/perfil' ? 'Meu perfil' : 'Painel')}</h1>
          </div>
          <div className="user">
            <NotificationCenter />
            <Link className="user-name" to="/perfil" title={`${ROLE_LABEL[staff.role]} · Meu perfil`}>{firstName}</Link>
            <OwnAvatar name={staff.name} />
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
