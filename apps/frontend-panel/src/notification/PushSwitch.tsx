// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';
import { useNotificationPermission } from '@adatechnology/notification-ui';

import { SwitchRow } from './SwitchRow';
import { notificationClient } from './notificationClient';
import { canUseWebPush, registerPanelServiceWorker } from './pushPermission';

const LABEL = 'Avisos no navegador';
const HINT_ON = 'Chegam neste aparelho mesmo com o painel fechado.';
const HINT_OFF = 'Receba reservas e pedidos novos mesmo com o painel fechado.';

type PushState = { readonly kind: 'loading' } | { readonly kind: 'unavailable' } | { readonly kind: 'ready'; readonly vapidPublicKey: string };

// "Avisos no navegador": web push of the notification module for this browser. Hidden when the deploy has no VAPID keys.
export function PushSwitch(): ReactNode {
  const [state, setState] = useState<PushState>({ kind: 'loading' });
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | undefined>(undefined);

  useEffect(() => {
    let isActive = true;
    async function load(): Promise<void> {
      try {
        const vapidPublicKey = await notificationClient.getVapidPublicKey();
        const worker = vapidPublicKey ? await registerPanelServiceWorker() : undefined;
        if (!isActive) return;
        setRegistration(worker);
        setState(vapidPublicKey ? { kind: 'ready', vapidPublicKey } : { kind: 'unavailable' });
      } catch {
        if (isActive) setState({ kind: 'unavailable' });
      }
    }
    void load();
    return () => { isActive = false; };
  }, []);

  if (state.kind !== 'ready') return null;
  return <PushSwitchRow vapidPublicKey={state.vapidPublicKey} registration={registration} />;
}

function PushSwitchRow({ vapidPublicKey, registration }: { readonly vapidPublicKey: string; readonly registration: ServiceWorkerRegistration | undefined }): ReactNode {
  const push = useNotificationPermission({ vapidPublicKey, ...(registration ? { serviceWorkerRegistration: registration } : {}) });
  const isOn = push.isSubscribed && push.permission === 'granted';

  if (!canUseWebPush() || !push.isSupported) return <p className="bell-prefs-hint" role="status">{LABEL}: este navegador não oferece avisos fora da aba.</p>;
  if (push.permission === 'denied') return <p className="bell-prefs-hint" role="status">{LABEL}: bloqueados neste navegador. Libere nas configurações do site e tente de novo.</p>;

  async function handleToggle(): Promise<void> {
    if (push.isPending) return;
    if (isOn) await push.disableNotifications();
    else await push.requestPermission();
  }

  return (
    <>
      <SwitchRow label={LABEL} hint={isOn ? HINT_ON : HINT_OFF} isOn={isOn} onToggle={() => void handleToggle()} />
      {push.error ? <p className="bell-prefs-hint" role="alert">Não foi possível ligar agora. Tente de novo.</p> : null}
    </>
  );
}
