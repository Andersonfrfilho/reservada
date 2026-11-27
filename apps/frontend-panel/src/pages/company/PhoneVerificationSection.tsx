// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { fetchPhoneVerification, savePhoneVerification, type PhoneVerificationSetting } from '@/api/guestAccountApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { SelectMenu } from '@/ui/SelectMenu';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

// The method is a company setting; options without a configured provider show with the reason and cannot be picked.
export function PhoneVerificationSection(): ReactNode {
  const toast = useToast();
  const resource = useResource(fetchPhoneVerification, []);
  const [saved, setSaved] = useState<PhoneVerificationSetting | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const setting = saved ?? resource.data;

  async function handleChange(method: string): Promise<void> {
    setError(undefined);
    try {
      setSaved(await savePhoneVerification(method));
      toast.success('Método de verificação salvo.');
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  if (resource.error && !setting) return <ErrorState message={resource.error} onRetry={resource.reload} />;
  if (!setting) return <LoadingState label="Carregando…" />;
  const unavailable = setting.options.filter((option) => !option.isAvailable);

  return (
    <section className="card company-card" aria-labelledby="company-phone-verification">
      <h2 id="company-phone-verification">Verificação do telefone do hóspede</h2>
      <p className="hint">Como o hóspede prova que o telefone novo é dele. O padrão é gratuito: ele envia uma mensagem pronta pelo WhatsApp da empresa.</p>
      <div className="form-grid">
        <div className="is-wide">
          <SelectMenu id="phone-verification-method" label="Método de verificação" value={setting.selected}
            options={setting.options.map((option) => ({ id: option.id, label: option.label, ...(option.isAvailable ? {} : { isDisabled: true, description: `Indisponível: ${option.reason ?? 'não configurado'}` }) }))}
            onChange={(method) => { if (setting.options.find((option) => option.id === method)?.isAvailable) void handleChange(method); }} />
        </div>
      </div>
      {unavailable.length > 0 ? <ul className="hint">{unavailable.map((option) => <li key={option.id}>{option.label}: {option.reason ?? 'não configurado'}</li>)}</ul> : null}
      {error ? <p role="alert" className="field-error">{error}</p> : null}
    </section>
  );
}
