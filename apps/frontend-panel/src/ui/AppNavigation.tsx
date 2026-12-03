// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '@/auth/AuthContext';
import { usePendingNewsCount } from '@/content/usePendingNewsCount';

import { Icon } from './Icon';
import { GroupedNav, type GroupedNavGroup, type GroupedNavLabels } from './groupedNav/GroupedNav';
import { Modal } from './Modal';
import { NAV_GROUPS, countHiddenBadges, describeMoreButton, pickMobileBarEntries } from './navigation';

import '@/styles/appNavigation.css';

const NEWS_PATH = '/novidades';
const NEWS_PERMISSION = 'content:manage';
const STORAGE_KEY = 'reservada.panel.nav.collapsed';
const LABELS: GroupedNavLabels = {
  navigation: 'Principal', search: 'Buscar no menu', searchPlaceholder: 'Buscar no menu (Ctrl+K)', noResults: 'Nada encontrado no menu.',
  expandGroup: 'abrir', collapseGroup: 'recolher', chevron: <Icon name="chevron-down" />, searchIcon: <Icon name="search" />,
};

// Desktop: the grouped searchable menu. Phone: a bar with the main entries plus "Mais", which opens the same menu in a sheet.
export function AppNavigation(): ReactNode {
  const { can } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const pendingNewsCount = usePendingNewsCount({ isEnabled: can(NEWS_PERMISSION), pathname });
  useEffect(() => setIsSheetOpen(false), [pathname]);

  const groups: GroupedNavGroup[] = NAV_GROUPS
    .map((group) => ({ id: group.id, label: group.label, items: group.entries.filter((entry) => can(entry.permission)).map((entry) => ({ id: entry.to, label: entry.label, to: entry.to, icon: <Icon name={entry.icon} />, ...(entry.keywords ? { keywords: entry.keywords } : {}), ...(entry.to === NEWS_PATH && pendingNewsCount > 0 ? { badge: pendingNewsCount } : {}) })) }))
    .filter((group) => group.items.length > 0);
  const barEntries = pickMobileBarEntries(can);
  const hiddenPendingCount = countHiddenBadges({ items: groups.flatMap((group) => group.items), barEntries });
  const moreLabel = describeMoreButton(hiddenPendingCount);

  return (
    <>
      <div className="nav-desktop"><GroupedNav groups={groups} currentPath={pathname} onNavigate={navigate} storageKey={STORAGE_KEY} labels={LABELS} /></div>
      <nav className="nav-mobile-bar" aria-label="Principal">
        {barEntries.map((entry) => <NavLink key={entry.to} to={entry.to}><Icon name={entry.icon} /><span>{entry.label}</span></NavLink>)}
        <button type="button" aria-haspopup="dialog" aria-label={moreLabel} onClick={() => setIsSheetOpen(true)}>
          <Icon name="dots" /><span>Mais</span>{hiddenPendingCount > 0 ? <span className="nav-mobile-badge" aria-hidden="true">{hiddenPendingCount}</span> : null}
        </button>
      </nav>
      {isSheetOpen ? (
        <Modal title="Menu" onClose={() => setIsSheetOpen(false)}>
          <div className="nav-sheet"><GroupedNav groups={groups} currentPath={pathname} onNavigate={navigate} storageKey={STORAGE_KEY} labels={LABELS} isShortcutEnabled={false} /></div>
        </Modal>
      ) : null}
    </>
  );
}
