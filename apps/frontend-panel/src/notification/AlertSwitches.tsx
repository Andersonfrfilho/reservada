// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { PushSwitch } from './PushSwitch';
import { SwitchRow } from './SwitchRow';
import { canShowBrowserAlert, playAlertSound, requestBrowserAlertPermission, saveAlertPreferences, type AlertPreferences } from './notificationAlerts';

type AlertSwitchesProps = { readonly preferences: AlertPreferences; readonly onChange: (next: AlertPreferences) => void };


// Both alerts are per device and start off; the browser permission is asked only when the person turns the browser alert on.
export function AlertSwitches({ preferences, onChange }: AlertSwitchesProps): ReactNode {
  const [blockedHint, setBlockedHint] = useState('');

  function commit(next: AlertPreferences): void {
    saveAlertPreferences(next);
    onChange(next);
  }

  async function handleBrowserAlertToggle(): Promise<void> {
    if (preferences.isBrowserAlertOn) return commit({ ...preferences, isBrowserAlertOn: false });
    const isAllowed = await requestBrowserAlertPermission();
    setBlockedHint(isAllowed ? '' : 'Este navegador bloqueou os avisos. Libere nas configurações do site.');
    if (isAllowed) commit({ ...preferences, isBrowserAlertOn: true });
  }

  function handleSoundToggle(): void {
    if (!preferences.isSoundOn) playAlertSound();
    commit({ ...preferences, isSoundOn: !preferences.isSoundOn });
  }

  return (
    <section className="bell-prefs" aria-label="Avisos neste aparelho">
      <h3>Neste aparelho</h3>
      {canShowBrowserAlert() ? <SwitchRow label="Aviso na tela" hint="Mostra no canto da tela, enquanto o painel está aberto." isOn={preferences.isBrowserAlertOn} onToggle={() => void handleBrowserAlertToggle()} /> : null}
      {blockedHint ? <p className="bell-prefs-hint" role="status">{blockedHint}</p> : null}
      <PushSwitch />
      <SwitchRow label="Som" hint="Um toque curto a cada aviso novo." isOn={preferences.isSoundOn} onToggle={handleSoundToggle} />
    </section>
  );
}
