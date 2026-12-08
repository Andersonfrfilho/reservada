// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PaymentsProvider, ProviderConnectionForm, type ProviderConnectionTestResult, type ProviderFieldConfig } from '@adatechnology/payments-ui';
import '@adatechnology/payments-ui/styles.css';
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import {
  fetchStripeConnection, removeStripeConnection, saveStripeConnection, testStripeConnection, type SaveStripeConnectionInput, type StripeConnection,
} from '@/api/stripeConnectionApi';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Icon } from '@/ui/Icon';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@/styles/connection.css';
import '@/styles/payments.css';

import { ConnectionValue } from './ConnectionValue';
import { describeStripeTestStatus as describeTestStatus, ENVIRONMENT_LABEL } from './paymentConnectionLabels';

function toInput(values: Readonly<Record<string, string>>): SaveStripeConnectionInput {
  return {
    ...(values['secretKey'] ? { secretKey: values['secretKey'] } : {}),
    ...(values['publishableKey'] ? { publishableKey: values['publishableKey'] } : {}),
    ...(values['webhookSecret'] ? { webhookSecret: values['webhookSecret'] } : {}),
  };
}

function ConnectionStatus({ connection }: { readonly connection: StripeConnection }): ReactNode {
  if (!connection.isConfigured) return <p className="muted">Sem a Stripe conectada, nada é cobrado pelo site nem pelo robô: Pix, cartão e boleto ficam desligados.</p>;
  const outcome = describeTestStatus(connection.lastTestStatus);
  return (
    <div className="payment-connection-status">
      <Chip tone="teal">{ENVIRONMENT_LABEL[connection.environment]}</Chip>
      {outcome ? <Chip tone={outcome.isOk ? 'green' : 'red'}><Icon name={outcome.isOk ? 'check' : 'close'} />{outcome.isOk ? 'Testada' : 'Teste falhou'} em {formatDateTime(connection.lastTestedAt)}</Chip> : <Chip tone="amber">Ainda não testada</Chip>}
          </div>
  );
}

function StoredKeys({ connection }: { readonly connection: Extract<StripeConnection, { isConfigured: true }> }): ReactNode {
  const rows: readonly (readonly [string, string])[] = [
    ['Chave secreta', connection.secretKeyHint],
    ['Chave publicável', connection.publishableKey],
    ['Segredo do webhook', connection.webhookSecretHint ?? 'não configurado'],
  ];
  return (
    <dl className="connection-stored-keys" aria-label="Chaves guardadas">
      {rows.map(([label, value]) => (<div key={label}><dt>{label}</dt><dd><code>{value}</code></dd></div>))}
    </dl>
  );
}

function WebhookAddress({ webhookUrl }: { readonly webhookUrl: string }): ReactNode {
  const toast = useToast();
  async function handleCopy(): Promise<void> {
    await navigator.clipboard.writeText(webhookUrl);
    toast.success('Endereço copiado.');
  }
  return (
    <div className="connection-webhook">
      <label htmlFor="stripe-webhook-url">Endereço do aviso de pagamento (na Stripe: Desenvolvedores → Webhooks → Adicionar destino; depois cole aqui o segredo whsec_ que ela mostra)</label>
      <div className="connection-copy">
        <ConnectionValue id="stripe-webhook-url" value={webhookUrl} />
        <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleCopy()}><Icon name="copy" />Copiar</button>
      </div>
    </div>
  );
}

// The company's Stripe account, the only gateway: card (with Apple Pay and Google Pay), Pix and boleto. The form never gets a secret back.
export function StripeConnectionSection(): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const resource = useResource(fetchStripeConnection, []);
  const [isRemoving, setIsRemoving] = useState(false);
  const [formVersion, setFormVersion] = useState(0);
  const connection = resource.data;

  if (resource.isLoading && !connection) return <LoadingState />;
  if (resource.error && !connection) return <ErrorState message={resource.error} onRetry={resource.reload} />;
  if (!connection) return null;

  const fields: readonly ProviderFieldConfig[] = [
    { key: 'secretKey', label: 'Chave secreta', isSecret: true, isRequired: !connection.isConfigured, isConfigured: connection.isConfigured, hint: connection.isConfigured ? `Guardada: ${connection.secretKeyHint}. Para trocar, digite a nova; em branco mantém esta.` : 'Prefira uma chave restrita (rk_test_ ou rk_live_), só com as permissões necessárias; a chave secreta completa (sk_test_ ou sk_live_) também vale. O ambiente vem da chave.' },
    { key: 'publishableKey', label: 'Chave publicável', isRequired: !connection.isConfigured, hint: connection.isConfigured ? `Guardada: ${connection.publishableKey}. Para trocar, digite a nova; em branco mantém esta.` : 'Começa com pk_test_ ou pk_live_, do mesmo modo da chave secreta.' },
    { key: 'webhookSecret', label: 'Segredo do webhook', isSecret: true, isConfigured: connection.isConfigured && connection.hasWebhookSecret, hint: connection.isConfigured && connection.webhookSecretHint ? `Guardado: ${connection.webhookSecretHint}. Para trocar, digite o novo; em branco mantém este.` : 'Começa com whsec_. Aparece na Stripe depois de cadastrar o endereço do aviso.' },
  ];

  async function handleSave(values: Readonly<Record<string, string>>): Promise<void> {
    resource.setData(await saveStripeConnection(toInput(values)));
    setFormVersion((version) => version + 1);
    toast.success('Conexão com a Stripe salva.');
  }

  async function handleTest(): Promise<ProviderConnectionTestResult> {
    const tested = await testStripeConnection();
    resource.setData(tested);
    return describeTestStatus(tested.test.status) ?? { isOk: false, message: 'Não foi possível testar.' };
  }

  async function handleRemove(): Promise<void> {
    const isConfirmed = await confirm({ title: 'Desconectar a Stripe?', message: 'As chaves guardadas serão apagadas e as novas reservas deixam de ser cobradas. Cobranças já criadas continuam na Stripe.', confirmLabel: 'Desconectar', isDestructive: true });
    if (!isConfirmed) return;
    setIsRemoving(true);
    try {
      resource.setData(await removeStripeConnection());
      toast.success('Stripe desconectada.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsRemoving(false);
    }
  }

  return (
    <section className="card company-card" aria-labelledby="company-stripe-connection">
      <h2 id="company-stripe-connection">Conexão com a Stripe</h2>
      <p className="hint">Cobra Apple Pay e Google Pay direto na página; com o Asaas conectado, Pix, boleto e cartão (parcelado) ficam no Asaas. Sem o Asaas, a Stripe cobra tudo (Pix, boleto e cartão). O dinheiro cai na conta Stripe da empresa; as chaves ficam guardadas cifradas e nunca voltam para a tela.</p>
      <ConnectionStatus connection={connection} />
      {connection.isConfigured ? <StoredKeys connection={connection} /> : null}
      <WebhookAddress webhookUrl={connection.webhookUrl} />
      <div className="reservada-payments">
        <PaymentsProvider>
          <ProviderConnectionForm key={`${connection.isConfigured ? 'connected' : 'disconnected'}-${formVersion}`} providerName="Stripe" isConnected={connection.isConfigured} fields={fields} onSave={handleSave} {...(connection.isConfigured ? { onTest: handleTest } : {})} />
        </PaymentsProvider>
      </div>
      {connection.isConfigured ? (
        <div className="payment-connection-actions"><button type="button" className="btn btn-danger btn-small" disabled={isRemoving} onClick={() => void handleRemove()}><Icon name="trash" />Desconectar</button></div>
      ) : null}
    </section>
  );
}
