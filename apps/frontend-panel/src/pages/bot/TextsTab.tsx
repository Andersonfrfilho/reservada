// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NotificationProvider, TemplateDefinitionsEditor, type NotificationTheme } from '@adatechnology/notification-ui';
import '@adatechnology/notification-ui/styles.css';

import { useTenantBrand } from '@/brand/TenantBrandContext';
import { notificationClient } from '@/notification/notificationClient';
import { useToast } from '@/ui/Toast';

import { TemplateListTable } from './TemplateListTable';

import '@/styles/notification.css';

const THEME: NotificationTheme = { rootClassName: 'reservada-templates sdk-panel' };
const WHATSAPP_ONLY = ['whatsapp'] as const;

// Everything the robot says, and the reply suggested on a reservation, as templates of the notification module.
export function TextsTab(): ReactNode {
  const toast = useToast();
  const brand = useTenantBrand();
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } }));
  return (
    <QueryClientProvider client={queryClient}>
      <NotificationProvider client={notificationClient} theme={THEME} pollIntervalSeconds={0}>
        <TemplateDefinitionsEditor
          channels={WHATSAPP_ONLY}
          senderName={brand.name}
          renderList={(list) => <TemplateListTable {...list} />}
          onSaved={() => toast.success('Texto salvo. O robô já usa a nova versão.')}
          onRestored={() => toast.success('Texto padrão restaurado.')}
        />
      </NotificationProvider>
    </QueryClientProvider>
  );
}
