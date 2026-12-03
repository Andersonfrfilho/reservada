// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PaymentsProvider, ProviderConnectionForm, type ProviderConnectionTestResult, type ProviderFieldConfig } from '@adatechnology/payments-ui';
import '@adatechnology/payments-ui/styles.css';
import { useState, type ReactNode } from 'react';

import {
  fetchPaymentConnection, removePaymentConnection, savePaymentConnection, testPaymentConnection, type PaymentConnection, type SavePaymentConnectionInput,
} from '@/api/paymentConnectionApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Icon } from '@/ui/Icon';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@/styles/payments.css';

import { describeTestStatus, ENVIRONMENT_LABEL } from './paymentConnectionLabels';

function toInput(values: Readonly<Record<string, string>>): SavePaymentConnectionInput {
  return { ...(values['apiKey'] ? { apiKey: values['apiKey'] } : {}), ...(values['webhookToken'] ? { webhookToken: values['webhookToken'] } : {}) };
}

function ConnectionStatus({ connection }: { readonly connection: PaymentConnection }): ReactNode {
  if (!connection.isConfigured) return <p className="muted">Sem conexão, o site e o robô não cobram nada: a reserva segue como hoje.</p>;
  const outcome = describeTestStatus(connection.lastTestStatus);
  return (
    <div className="payment-connection-status">
      <Chip tone="teal">{ENVIRONMENT_LABEL[connection.environment]}</Chip>
      {outcome ? <Chip tone={outcome.isOk ? 'green' : 'red'}><Icon name={outcome.isOk ? 'check' : 'close'} />{outcome.isOk ? 'Testada' : 'Teste falhou'} em {formatDateTime(connection.lastTestedAt)}</Chip> : <Chip tone="amber">Ainda não testada</Chip>}
      <span className="muted">Token do webhook: {connection.hasWebhookToken ? 'configurado' : 'não configurado'}</span>
    </div>
  );
}

// The company's Asaas account: the form never gets a secret back, only "configurada", the environment and when the key was last tested.
export function PaymentConnectionSection(): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const resource = useResource(fetchPaymentConnection, []);
  const [isRemoving, setIsRemoving] = useState(false);
  const connection = resource.data;

  if (resource.isLoading && !connection) return <LoadingState />;
  if (resource.error && !connection) return <ErrorState message={resource.error} onRetry={resource.reload} />;
  if (!connection) return null;

  const fields: readonly ProviderFieldConfig[] = [
    { key: 'apiKey', label: 'Chave de API do Asaas', isSecret: true, isRequired: true, isConfigured: connection.isConfigured, hint: 'Começa com $aact_hmlg_ (sandbox) ou $aact_prod_ (produção): o ambiente vem da chave.' },
    { key: 'webhookToken', label: 'Token do webhook', isSecret: true, isConfigured: connection.isConfigured && connection.hasWebhookToken, hint: 'Mínimo de 32 caracteres. O mesmo token vai no aviso de pagamento do Asaas.' },
  ];

  async function handleSave(values: Readonly<Record<string, string>>): Promise<void> {
    resource.setData(await savePaymentConnection(toInput(values)));
  }

  // A key typed but not saved yet is saved first: the test always runs on what the server holds.
  async function handleTest(values: Readonly<Record<string, string>>): Promise<ProviderConnectionTestResult> {
    const input = toInput(values);
    if (Object.keys(input).length > 0) await savePaymentConnection(input);
    const tested = await testPaymentConnection();
    resource.setData(tested);
    const outcome = tested.isConfigured ? describeTestStatus(tested.lastTestStatus) : undefined;
    return outcome ?? { isOk: false, message: 'Não foi possível testar.' };
  }

  async function handleRemove(): Promise<void> {
    const isConfirmed = await confirm({ title: 'Desconectar o Asaas?', message: 'A chave e o token guardados serão apagados e o site e o robô deixam de cobrar. Cobranças já criadas continuam no Asaas.', confirmLabel: 'Desconectar', isDestructive: true });
    if (!isConfirmed) return;
    setIsRemoving(true);
    try {
      resource.setData(await removePaymentConnection());
      toast.success('Asaas desconectado.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsRemoving(false);
    }
  }

  return (
    <section className="card company-card" aria-labelledby="company-payment-connection">
      <h2 id="company-payment-connection">Conexão com o Asaas</h2>
      <p className="hint">O dinheiro das reservas cai direto na conta do Asaas da empresa. A chave fica guardada cifrada e nunca volta para a tela.</p>
      <ConnectionStatus connection={connection} />
      <div className="reservada-payments">
        <PaymentsProvider>
          <ProviderConnectionForm key={connection.isConfigured ? 'connected' : 'disconnected'} providerName="Asaas" isConnected={connection.isConfigured} fields={fields} onSave={handleSave} {...(connection.isConfigured ? { onTest: handleTest } : {})} />
        </PaymentsProvider>
      </div>
      {connection.isConfigured ? (
        <div className="payment-connection-actions"><button type="button" className="btn btn-danger btn-small" disabled={isRemoving} onClick={() => void handleRemove()}><Icon name="trash" />Desconectar</button></div>
      ) : null}
    </section>
  );
}
