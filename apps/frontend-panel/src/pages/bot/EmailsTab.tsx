// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NotificationProvider, TemplateDefinitionsEditor, type NotificationTheme } from '@adatechnology/notification-ui';
import '@adatechnology/notification-ui/styles.css';

import { notificationClient } from '@/notification/notificationClient';
import { useToast } from '@/ui/Toast';

import '@/styles/notification.css';

const THEME: NotificationTheme = { rootClassName: 'reservada-templates sdk-panel' };
const EMAIL_ONLY = ['email'] as const;

// The e-mail models the system sends (guest, team and account), edited as HTML with the module's own editor and preview.
export function EmailsTab(): ReactNode {
  const toast = useToast();
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } }));
  return (
    <QueryClientProvider client={queryClient}>
      <NotificationProvider client={notificationClient} theme={THEME} pollIntervalSeconds={0}>
        <TemplateDefinitionsEditor
          channels={EMAIL_ONLY}
          onSaved={() => toast.success('Modelo salvo. Os próximos e-mails já usam a nova versão.')}
          onRestored={() => toast.success('Modelo padrão restaurado.')}
        />
      </NotificationProvider>
    </QueryClientProvider>
  );
}
