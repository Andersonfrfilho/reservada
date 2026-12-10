// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { generatePaymentWebhookToken } from '@/api/paymentConnectionApi';
import { errorMessage } from '@/api/http';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

import { ConnectionValue } from './ConnectionValue';

type PaymentWebhookTokenProps = { readonly hasWebhookToken: boolean; readonly onGenerated: () => void };

// The server makes the token and shows it once: it lives only in this component's state until the owner says it was pasted in Asaas.
export function PaymentWebhookToken({ hasWebhookToken, onGenerated }: PaymentWebhookTokenProps): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const [freshToken, setFreshToken] = useState<string | undefined>(undefined);
  const [isGenerating, setIsGenerating] = useState(false);

  async function handleGenerate(): Promise<void> {
    if (hasWebhookToken) {
      const isConfirmed = await confirm({ title: 'Gerar um novo token?', message: 'O token atual deixa de valer agora: os avisos do Asaas serão recusados até você colar o novo token no cadastro do webhook.', confirmLabel: 'Gerar novo token' });
      if (!isConfirmed) return;
    }
    setIsGenerating(true);
    try {
      const generated = await generatePaymentWebhookToken();
      setFreshToken(generated.webhookToken);
      onGenerated();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleCopy(): Promise<void> {
    if (!freshToken) return;
    await navigator.clipboard.writeText(freshToken);
    toast.success('Token copiado.');
  }

  return (
    <div className="connection-webhook">
      <label htmlFor="payment-webhook-token">Token do webhook</label>
      {freshToken ? (
        <>
          <div className="connection-copy">
            <ConnectionValue id="payment-webhook-token" value={freshToken} />
            <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleCopy()}><Icon name="copy" />Copiar</button>
            <button type="button" className="btn btn-secondary btn-small" onClick={() => setFreshToken(undefined)}><Icon name="check" />Já colei no Asaas</button>
          </div>
          <small className="muted">Este token aparece só agora e não volta a ser mostrado. Cole-o em Integrações → Webhooks → Token de autenticação, no Asaas.</small>
        </>
      ) : (
        <div className="connection-copy">
          <span className="muted">{hasWebhookToken ? 'Configurado. Por segurança, o token não volta para a tela.' : 'Ainda não gerado: sem ele o aviso do Asaas é recusado e o pagamento não baixa a reserva.'}</span>
          <button type="button" className="btn btn-secondary btn-small" disabled={isGenerating} onClick={() => void handleGenerate()}>{hasWebhookToken ? 'Gerar novo token' : 'Gerar token'}</button>
        </div>
      )}
    </div>
  );
}
