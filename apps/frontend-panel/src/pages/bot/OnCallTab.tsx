// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { getOnCallContact, saveOnCallContact, type OnCallContact } from '@/api/onCallApi';
import { useResource } from '@/hooks/useResource';
import { isValidPhone, maskPhone } from '@/lib/phoneMask';
import { Field, Toggle } from '@/ui/Field';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

type OnCallFormProps = { readonly contact: OnCallContact; readonly onSaved: (contact: OnCallContact) => void };

function OnCallForm({ contact, onSaved }: OnCallFormProps): ReactNode {
  const toast = useToast();
  const [isEnabled, setIsEnabled] = useState(contact.isEnabled);
  const [phone, setPhone] = useState(maskPhone(contact.phone));
  const [label, setLabel] = useState(contact.label);
  const [isSaving, setIsSaving] = useState(false);
  const phoneError = (isEnabled || phone !== '') && !isValidPhone(phone) ? 'Informe o telefone com DDD' : undefined;

  async function handleSave(): Promise<void> {
    if (phoneError) return;
    setIsSaving(true);
    try {
      onSaved(await saveOnCallContact({ isEnabled, phone: phone.replace(/\D/g, ''), label: label.trim() }));
      toast.success('Plantão salvo.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="card" aria-labelledby="on-call-title">
      <h2 id="on-call-title">Plantão para hóspedes</h2>
      <p className="hint">Quem está hospedado e pede uma pessoa fora do horário de atendimento recebe este contato (botão do WhatsApp) e a equipe recebe um alerta urgente (sino e e-mail). Sem plantão, o robô diz que a equipe responde no próximo horário.</p>
      <Toggle label="Oferecer o contato de plantão fora do horário" isChecked={isEnabled} isDisabled={isSaving} onChange={setIsEnabled} />
      <div className="form-grid">
        <Field label="Telefone do plantão (WhatsApp)" hint="Com DDD" error={phoneError}>
          {(props) => <input {...props} inputMode="tel" autoComplete="off" placeholder="(00) 00000-0000" value={phone} disabled={isSaving} onChange={(event) => setPhone(maskPhone(event.target.value))} />}
        </Field>
        <Field label="Nome do contato" hint="Opcional, ex.: o gerente de plantão">
          {(props) => <input {...props} maxLength={60} value={label} disabled={isSaving} onChange={(event) => setLabel(event.target.value)} />}
        </Field>
      </div>
      <button type="button" className="btn btn-primary" disabled={isSaving || phoneError !== undefined} aria-busy={isSaving} onClick={() => void handleSave()}>Salvar</button>
    </section>
  );
}

export function OnCallTab(): ReactNode {
  const resource = useResource(getOnCallContact, []);
  if (resource.isLoading && !resource.data) return <LoadingState />;
  if (resource.error && !resource.data) return <ErrorState message={resource.error} onRetry={resource.reload} />;
  if (!resource.data) return null;
  return <OnCallForm key={`${resource.data.phone}:${resource.data.isEnabled}`} contact={resource.data} onSaved={resource.setData} />;
}
