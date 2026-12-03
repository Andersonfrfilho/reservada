// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NotificationBell, NotificationList, NotificationProvider, useMarkAsRead, useNotificationStream, type NotificationListProps, type NotificationTheme } from '@adatechnology/notification-ui';
import '@adatechnology/notification-ui/styles.css';

import { Tooltip } from '@/ui/Tooltip';

import { AlertSwitches } from './AlertSwitches';
import { loadAlertPreferences, playAlertSound, showBrowserAlert, type AlertPreferences } from './notificationAlerts';
import { notificationClient } from './notificationClient';

import '@/styles/notificationBell.css';

type NotificationSummary = Parameters<NonNullable<NotificationListProps['onSelect']>>[0];

const THEME: NotificationTheme = { rootClassName: 'reservada-bell' };
const FALLBACK_POLL_SECONDS = 60;
const CREATED_EVENT = 'notification.created';
export const NOTIFICATION_CREATED_BROWSER_EVENT = 'reservada:notification-created';

// Only paths inside the panel: a notice never sends the person to another site.
function readPanelLink(notification: NotificationSummary): string | undefined {
  const link = notification.payload['link'];
  return typeof link === 'string' && link.startsWith('/') && !link.startsWith('//') ? link : undefined;
}

type BellPanelProps = { readonly preferences: AlertPreferences; readonly onPreferencesChange: (next: AlertPreferences) => void };

function BellPanel({ preferences, onPreferencesChange }: BellPanelProps): ReactNode {
  const navigate = useNavigate();
  const markAsRead = useMarkAsRead();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;

  const handleStreamEvent = useCallback((event: { event: string; data: unknown }): void => {
    if (event.event !== CREATED_EVENT) return;
    window.dispatchEvent(new Event(NOTIFICATION_CREATED_BROWSER_EVENT));
    const { isBrowserAlertOn, isSoundOn } = preferencesRef.current;
    const title = typeof event.data === 'object' && event.data !== null && 'title' in event.data ? String((event.data as { title: unknown }).title) : 'Novo aviso';
    if (isSoundOn) playAlertSound();
    if (isBrowserAlertOn) showBrowserAlert({ title });
  }, []);
  useNotificationStream({ enabled: true, onEvent: handleStreamEvent });

  useEffect(() => {
    if (!isOpen) return;
    const close = (event: Event): void => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (event instanceof MouseEvent && containerRef.current?.contains(event.target as Node)) return;
      setIsOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [isOpen]);

  function handleSelect(notification: NotificationSummary): void {
    if (!notification.readAt) markAsRead.mutate(notification.id);
    const link = readPanelLink(notification);
    if (!link) return;
    setIsOpen(false);
    navigate(link);
  }

  return (
    <div className={isOpen ? 'bell-center is-open' : 'bell-center'} ref={containerRef}>
      <Tooltip text="Avisos da equipe"><NotificationBell onClick={() => setIsOpen((current) => !current)} /></Tooltip>
      {isOpen ? (
        <div className="bell-popover" role="dialog" aria-label="Avisos da equipe">
          <NotificationList onSelect={handleSelect} renderEmpty={() => <p className="bell-empty">Nenhum aviso por enquanto. Reservas, pedidos e conversas novas aparecem aqui.</p>} />
          <AlertSwitches preferences={preferences} onChange={onPreferencesChange} />
        </div>
      ) : null}
    </div>
  );
}

// The team's inbox (notification module): bell with unread counter in the topbar, list with link to each item, live by SSE.
export function NotificationCenter(): ReactNode {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: true } } }));
  const [preferences, setPreferences] = useState(loadAlertPreferences);
  return (
    <QueryClientProvider client={queryClient}>
      <NotificationProvider client={notificationClient} theme={THEME} pollIntervalSeconds={FALLBACK_POLL_SECONDS}>
        <BellPanel preferences={preferences} onPreferencesChange={setPreferences} />
      </NotificationProvider>
    </QueryClientProvider>
  );
}
