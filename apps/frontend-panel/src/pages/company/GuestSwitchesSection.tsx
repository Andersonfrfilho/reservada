// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { fetchCompanySwitches, saveCompanySwitches, type CompanySwitches } from '@/api/companySwitchesApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { Toggle } from '@/ui/Field';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

// Each switch saves on its own, like the other company rules; both are on by default.
export function GuestSwitchesSection(): ReactNode {
  const toast = useToast();
  const resource = useResource(fetchCompanySwitches, []);
  const [saved, setSaved] = useState<CompanySwitches | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const switches = saved ?? resource.data;

  async function handleChange(changes: Partial<CompanySwitches>): Promise<void> {
    if (!switches) return;
    setError(undefined);
    try {
      setSaved(await saveCompanySwitches({ ...switches, ...changes }));
      toast.success('Configuração salva.');
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  if (resource.error && switches === undefined) return <ErrorState message={resource.error} onRetry={resource.reload} />;
  if (switches === undefined) return <LoadingState label="Carregando…" />;
  return (
    <section className="card company-card" aria-labelledby="company-guest-switches">
      <h2 id="company-guest-switches">Hóspede: surpresa e avisos</h2>
      <p className="hint">Pedir surpresa de boas-vindas: no site, no robô e na área do hóspede, pergunta gênero, nascimento e ocasião. Desligado, nada disso é perguntado (reservas que já têm esses dados continuam mostrando).</p>
      <Toggle label="Pedir surpresa de boas-vindas" isChecked={switches.isWelcomeSurpriseEnabled} onChange={(isWelcomeSurpriseEnabled) => void handleChange({ isWelcomeSurpriseEnabled })} />
      <p className="hint">Cada resumo enviado pelo WhatsApp é cobrado pela Meta; quem informou e-mail recebe o resumo por e-mail também. Vale para pedidos de reserva e de orçamento feitos pelo site.</p>
      <Toggle label="Enviar resumo do pedido do site pelo WhatsApp (reserva e orçamento)" isChecked={switches.isSiteRequestWhatsAppEnabled} onChange={(isSiteRequestWhatsAppEnabled) => void handleChange({ isSiteRequestWhatsAppEnabled })} />
      <p className="hint">Desligado, o hóspede escolhe um pacote no site e no robô; a oferta de pacotes para quem não decidiu deixa de ser usada.</p>
      <Toggle label="Permitir “Ainda não sei” na escolha do pacote" isChecked={switches.isUndecidedPackageAllowed} onChange={(isUndecidedPackageAllowed) => void handleChange({ isUndecidedPackageAllowed })} />
      <Toggle label="Chat com o robô no site e na Minha conta" isChecked={switches.isSiteChatEnabled} onChange={(isSiteChatEnabled) => void handleChange({ isSiteChatEnabled })} />
      <p className="hint">Quando o hóspede pede pratos na Minha conta, ele pode pagar na hora com Pix ou cartão (pelo mesmo gateway das reservas, com o desconto Pix). Desligado, o pedido é sempre pago no restaurante. Só aparece para o hóspede se a cobrança online das reservas estiver ligada e o gateway conectado.</p>
      <Toggle label="Permitir pagar o pedido de pratos online" isChecked={switches.isOrderPaymentEnabled} onChange={(isOrderPaymentEnabled) => void handleChange({ isOrderPaymentEnabled })} />
      {error ? <p role="alert" className="field-error">{error}</p> : null}
    </section>
  );
}
