// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PaymentsProvider, ProviderConnectionForm, type ProviderConnectionTestResult, type ProviderFieldConfig } from '@adatechnology/payments-ui';
import '@adatechnology/payments-ui/styles.css';
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import {
  fetchStripeConnection, removeStripeConnection, saveStripeConnection, testStripeConnection, type SaveStripeConnectionInput, type StripeConnection, type StripeMethod,
} from '@/api/stripeConnectionApi';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@/styles/connection.css';
import '@/styles/payments.css';

import { ConnectionValue } from './ConnectionValue';
import { describeStripeTestStatus as describeTestStatus, ENVIRONMENT_LABEL } from './paymentConnectionLabels';

const METHOD_LABEL: Readonly<Record<StripeMethod, string>> = {
  card: 'Cartão, Apple Pay e Google Pay (pagos na própria página)',
  pix: 'Pix',
};

function toInput(values: Readonly<Record<string, string>>): SaveStripeConnectionInput {
  return {
    ...(values['secretKey'] ? { secretKey: values['secretKey'] } : {}),
    ...(values['publishableKey'] ? { publishableKey: values['publishableKey'] } : {}),
    ...(values['webhookSecret'] ? { webhookSecret: values['webhookSecret'] } : {}),
  };
}

function ConnectionStatus({ connection }: { readonly connection: StripeConnection }): ReactNode {
  if (!connection.isConfigured) return <p className="muted">Sem a Stripe, tudo continua sendo cobrado pelo Asaas.</p>;
  const outcome = describeTestStatus(connection.lastTestStatus);
  return (
    <div className="payment-connection-status">
      <Chip tone="teal">{ENVIRONMENT_LABEL[connection.environment]}</Chip>
      {outcome ? <Chip tone={outcome.isOk ? 'green' : 'red'}><Icon name={outcome.isOk ? 'check' : 'close'} />{outcome.isOk ? 'Testada' : 'Teste falhou'} em {formatDateTime(connection.lastTestedAt)}</Chip> : <Chip tone="amber">Ainda não testada</Chip>}
      <span className="muted">Segredo do webhook: {connection.hasWebhookSecret ? 'configurado' : 'não configurado'}</span>
    </div>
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

function MethodsChoice({ connection, onSaved }: { readonly connection: Extract<StripeConnection, { isConfigured: true }>; readonly onSaved: (next: StripeConnection) => void }): ReactNode {
  const toast = useToast();
  const [isSaving, setIsSaving] = useState(false);
  async function toggle(method: StripeMethod, isOn: boolean): Promise<void> {
    const next = isOn ? [...connection.methods, method] : connection.methods.filter((candidate) => candidate !== method);
    if (next.length === 0) {
      toast.error('Deixe ao menos uma forma de pagamento na Stripe, ou desconecte.');
      return;
    }
    setIsSaving(true);
    try {
      onSaved(await saveStripeConnection({ methods: next }));
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }
  return (
    <fieldset className="stripe-methods">
      <legend>O que cobrar pela Stripe (o resto segue pelo Asaas)</legend>
      {(Object.keys(METHOD_LABEL) as StripeMethod[]).map((method) => (
        <Toggle key={method} label={METHOD_LABEL[method]} isChecked={connection.methods.includes(method)} isDisabled={isSaving} onChange={(isOn) => void toggle(method, isOn)} />
      ))}
      <p className="hint">Boleto continua pelo Asaas. A Stripe só passa a cobrar depois do teste da chave e com o segredo do webhook salvo.</p>
    </fieldset>
  );
}

// The company's Stripe account, beside the Asaas one, for a gradual move: the form never gets a secret back.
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
    { key: 'secretKey', label: 'Chave secreta', isSecret: true, isRequired: !connection.isConfigured, isConfigured: connection.isConfigured, hint: 'Começa com sk_test_ (teste) ou sk_live_ (produção): o ambiente vem da chave.' },
    { key: 'publishableKey', label: 'Chave publicável', isRequired: !connection.isConfigured, hint: connection.isConfigured ? `Guardada: ${connection.publishableKey.slice(0, 12)}…` : 'Começa com pk_test_ ou pk_live_, do mesmo modo da chave secreta.' },
    { key: 'webhookSecret', label: 'Segredo do webhook', isSecret: true, isConfigured: connection.isConfigured && connection.hasWebhookSecret, hint: 'Começa com whsec_. Aparece na Stripe depois de cadastrar o endereço do aviso.' },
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
    const isConfirmed = await confirm({ title: 'Desconectar a Stripe?', message: 'As chaves guardadas serão apagadas e tudo volta a ser cobrado pelo Asaas. Cobranças já criadas continuam na Stripe.', confirmLabel: 'Desconectar', isDestructive: true });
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
      <p className="hint">Para cobrar cartão com Apple Pay e Google Pay direto na página. O dinheiro cai na conta Stripe da empresa; as chaves ficam guardadas cifradas e nunca voltam para a tela.</p>
      <ConnectionStatus connection={connection} />
      {connection.isConfigured ? <WebhookAddress webhookUrl={connection.webhookUrl} /> : null}
      {connection.isConfigured ? <MethodsChoice connection={connection} onSaved={resource.setData} /> : null}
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
