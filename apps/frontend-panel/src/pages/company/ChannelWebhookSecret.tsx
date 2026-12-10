// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { generateChannelWebhookSecret } from '@/api/channelConnectionApi';
import { errorMessage } from '@/api/http';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

import { ConnectionValue } from './ConnectionValue';

type ChannelWebhookSecretProps = { readonly webhookUrl: string; readonly onGenerated: () => void };

// The server makes the secret and shows it once: it lives only in this component's state until the owner says it was pasted in the Beds24.
export function ChannelWebhookSecret({ webhookUrl, onGenerated }: ChannelWebhookSecretProps): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const [freshSecret, setFreshSecret] = useState<string | undefined>(undefined);
  const [isGenerating, setIsGenerating] = useState(false);

  async function handleGenerate(): Promise<void> {
    const isConfirmed = await confirm({ title: 'Gerar um novo segredo?', message: 'O segredo atual deixa de valer agora. Cole o novo no webhook da Beds24, senão os avisos de reserva serão recusados (a leitura a cada 10 minutos continua trazendo as reservas).', confirmLabel: 'Gerar segredo' });
    if (!isConfirmed) return;
    setIsGenerating(true);
    try {
      setFreshSecret((await generateChannelWebhookSecret()).webhookSecret);
      onGenerated();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleCopy(value: string, message: string): Promise<void> {
    await navigator.clipboard.writeText(value);
    toast.success(message);
  }

  return (
    <div className="connection-webhook">
      <label htmlFor="channel-webhook-url">Aviso de reserva (opcional, acelera a chegada das reservas)</label>
      <div className="connection-copy">
        <ConnectionValue id="channel-webhook-url" value={webhookUrl} />
        <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleCopy(webhookUrl, 'Endereço copiado.')}><Icon name="copy" />Copiar endereço</button>
      </div>
      {freshSecret ? (
        <div className="connection-copy">
          <ConnectionValue id="channel-webhook-secret" value={freshSecret} />
          <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleCopy(freshSecret, 'Segredo copiado.')}><Icon name="copy" />Copiar segredo</button>
          <button type="button" className="btn btn-secondary btn-small" onClick={() => setFreshSecret(undefined)}><Icon name="check" />Já colei na Beds24</button>
          <small className="muted">Este segredo aparece só agora. Na Beds24 (Properties → Access → Booking Webhook), cole o endereço acima em URL, escolha a versão "2 - no personal data" e envie o segredo no cabeçalho x-beds24-webhook-secret.</small>
        </div>
      ) : (
        <div className="connection-copy">
          <span className="muted">O segredo não volta para a tela. Sem ele a Beds24 não consegue avisar; a leitura a cada 10 minutos funciona do mesmo jeito.</span>
          <button type="button" className="btn btn-secondary btn-small" disabled={isGenerating} onClick={() => void handleGenerate()}>Gerar segredo</button>
        </div>
      )}
    </div>
  );
}
