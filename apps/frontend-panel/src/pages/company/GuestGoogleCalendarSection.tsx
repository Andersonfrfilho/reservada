// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { fetchGuestGoogleCalendarSwitch, saveGuestGoogleCalendarSwitch, type GuestGoogleCalendarSwitch } from '@/api/guestGoogleCalendarApi';
import { useResource } from '@/hooks/useResource';
import { Toggle } from '@/ui/Field';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

// Off by default. On, a guest can connect their own Google Calendar in Minha conta > Perfil; turning it off disconnects every guest and erases what was sent.
export function GuestGoogleCalendarSection(): ReactNode {
  const toast = useToast();
  const resource = useResource(fetchGuestGoogleCalendarSwitch, []);
  const [saved, setSaved] = useState<GuestGoogleCalendarSwitch | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const current = saved ?? resource.data;

  async function handleChange(isEnabled: boolean): Promise<void> {
    setError(undefined);
    try {
      setSaved(await saveGuestGoogleCalendarSwitch(isEnabled));
      toast.success('Configuração salva.');
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  if (resource.error && current === undefined) return <ErrorState message={resource.error} onRetry={resource.reload} />;
  if (current === undefined) return <LoadingState label="Carregando…" />;
  return (
    <section className="card company-card" aria-labelledby="company-guest-google-calendar">
      <h2 id="company-guest-google-calendar">Agenda Google do hóspede</h2>
      <p className="hint">O hóspede conecta a própria conta do Google em Minha conta &gt; Perfil e as reservas dele aparecem na agenda dele, e mudam sozinhas quando a data troca ou a reserva é cancelada. Vai só pacote, datas, horários, número de pessoas, código, link da reserva e como chegar: nunca CPF, e-mail, telefone, valores nem observações.</p>
      <Toggle label="Permitir que o hóspede conecte o Google Agenda" isChecked={current.isEnabled} onChange={(isEnabled) => void handleChange(isEnabled)} />
      <p className="hint">Desligar desconecta todos os hóspedes, revoga o acesso no Google e apaga as agendas que o sistema criou na conta deles.</p>
      {current.isEnabled && !current.isProviderConfigured ? <p className="hint" role="status">A integração com o Google ainda não está configurada neste ambiente: o hóspede não verá a opção até ela ser ligada.</p> : null}
      {error ? <p role="alert" className="field-error">{error}</p> : null}
    </section>
  );
}
