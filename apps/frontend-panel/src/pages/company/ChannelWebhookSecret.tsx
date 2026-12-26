// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { generateChannelWebhookSecret, type ChannelProperty } from '@/api/channelConnectionApi';
import { errorMessage } from '@/api/http';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

import { ConnectionValue } from './ConnectionValue';

const SECRET_HINT = 'O segredo não volta para a tela. Sem ele a Beds24 não consegue avisar; a leitura a cada 10 minutos funciona do mesmo jeito.';

type ChannelWebhookSecretProps = { readonly webhookUrl: string; readonly properties: readonly ChannelProperty[] };

async function copyValue(params: { readonly value: string; readonly onCopied: () => void }): Promise<void> {
  await navigator.clipboard.writeText(params.value);
  params.onCopied();
}

// The server makes the secret and shows it once: it lives only in this component's state until the owner says it was pasted in the Beds24. The secret is the property's own: it is how the server knows which one is speaking.
function PropertySecret({ property, isNamed }: { readonly property: ChannelProperty; readonly isNamed: boolean }): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const [freshSecret, setFreshSecret] = useState<string | undefined>(undefined);
  const [isGenerating, setIsGenerating] = useState(false);

  async function handleGenerate(): Promise<void> {
    const isConfirmed = await confirm({ title: isNamed ? `Gerar um novo segredo para a propriedade ${property.propertyId}?` : 'Gerar um novo segredo?', message: 'O segredo atual deixa de valer agora. Cole o novo no webhook da propriedade na Beds24, senão os avisos de reserva serão recusados (a leitura a cada 10 minutos continua trazendo as reservas).', confirmLabel: 'Gerar segredo' });
    if (!isConfirmed) return;
    setIsGenerating(true);
    try {
      setFreshSecret((await generateChannelWebhookSecret(property.id)).webhookSecret);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsGenerating(false);
    }
  }

  const name = isNamed ? <strong>Propriedade {property.propertyId}</strong> : null;
  return freshSecret ? (
    <div className="connection-copy">
      {name}
      <ConnectionValue id={`channel-webhook-secret-${property.id}`} value={freshSecret} />
      <button type="button" className="btn btn-secondary btn-small" onClick={() => void copyValue({ value: freshSecret, onCopied: () => toast.success('Segredo copiado.') })}><Icon name="copy" />Copiar segredo</button>
      <button type="button" className="btn btn-secondary btn-small" onClick={() => setFreshSecret(undefined)}><Icon name="check" />Já colei na Beds24</button>
      <small className="muted">Este segredo aparece só agora. Na Beds24 (Properties → Access → Booking Webhook), cole o endereço acima em URL, escolha a versão "2 - no personal data" e envie o segredo no cabeçalho x-beds24-webhook-secret.</small>
    </div>
  ) : (
    <div className="connection-copy">
      {name ?? <span className="muted">{SECRET_HINT}</span>}
      <button type="button" className="btn btn-secondary btn-small" disabled={isGenerating} {...(isNamed ? { 'aria-label': `Gerar segredo da propriedade ${property.propertyId}` } : {})} onClick={() => void handleGenerate()}>Gerar segredo</button>
    </div>
  );
}

export function ChannelWebhookSecret({ webhookUrl, properties }: ChannelWebhookSecretProps): ReactNode {
  const toast = useToast();
  const hasSeveral = properties.length > 1;
  return (
    <div className="connection-webhook">
      <label htmlFor="channel-webhook-url">Aviso de reserva (opcional, acelera a chegada das reservas)</label>
      <div className="connection-copy">
        <ConnectionValue id="channel-webhook-url" value={webhookUrl} />
        <button type="button" className="btn btn-secondary btn-small" onClick={() => void copyValue({ value: webhookUrl, onCopied: () => toast.success('Endereço copiado.') })}><Icon name="copy" />Copiar endereço</button>
      </div>
      {hasSeveral ? <span className="muted">O endereço é o mesmo para todas; cada propriedade tem o próprio segredo. {SECRET_HINT}</span> : null}
      {properties.map((property) => <PropertySecret key={property.id} property={property} isNamed={hasSeveral} />)}
    </div>
  );
}
