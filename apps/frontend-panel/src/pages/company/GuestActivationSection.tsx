// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { fetchGuestActivation, saveGuestActivation, type GuestActivationMode } from '@/api/guestAccountApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { Toggle } from '@/ui/Field';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

// Optional (default): the guest sees the "Ative sua conta" card and nothing is blocked. Required: actions that change data wait for e-mail and phone.
export function GuestActivationSection(): ReactNode {
  const toast = useToast();
  const resource = useResource(fetchGuestActivation, []);
  const [saved, setSaved] = useState<GuestActivationMode | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const mode = saved ?? resource.data?.mode;

  async function handleChange(isRequired: boolean): Promise<void> {
    setError(undefined);
    try {
      setSaved((await saveGuestActivation(isRequired ? 'required' : 'optional')).mode);
      toast.success('Regra de ativação salva.');
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  if (resource.error && mode === undefined) return <ErrorState message={resource.error} onRetry={resource.reload} />;
  if (mode === undefined) return <LoadingState label="Carregando…" />;
  return (
    <section className="card company-card" aria-labelledby="company-guest-activation">
      <h2 id="company-guest-activation">Ativação da conta do hóspede</h2>
      <p className="hint">O hóspede sempre vê o cartão &quot;Ative sua conta&quot; até confirmar o e-mail e o celular. Ligado, trocar a data, editar acompanhantes e pedir pratos só funcionam depois disso; fazer a reserva continua livre.</p>
      <Toggle label="Exigir e-mail e celular confirmados" isChecked={mode === 'required'} onChange={(isChecked) => void handleChange(isChecked)} />
      {error ? <p role="alert" className="field-error">{error}</p> : null}
    </section>
  );
}
