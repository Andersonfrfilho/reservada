// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { request } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { Chip } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';
import { PageHeader } from '@/ui/PageHeader';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@/styles/connection.css';

import { EvolutionLinesSection } from './whatsapp/EvolutionLinesSection';
import { WhatsAppProfileSection } from './whatsapp/WhatsAppProfileSection';

type Traffic = { readonly lastDay: number; readonly lastAt: string | null };
type Connection = {
  readonly mode: 'simulator' | 'meta';
  readonly isSimulatorEnabled: boolean;
  readonly apiVersion: string;
  readonly webhookUrl: string | null;
  readonly credentials: { readonly phoneNumberId: string | null; readonly hasAccessToken: boolean; readonly hasAppSecret: boolean; readonly hasVerifyToken: boolean } | null;
  readonly inbound: Traffic;
  readonly outbound: Traffic;
};

function CheckRow({ label, isOk }: { label: string; isOk: boolean }): ReactNode {
  return (
    <li className="connection-check">
      <Icon name={isOk ? 'check' : 'close'} />
      <span>{label}</span>
      <Chip tone={isOk ? 'green' : 'red'}>{isOk ? 'Configurado' : 'Falta'}</Chip>
    </li>
  );
}

function TrafficCard({ title, traffic }: { title: string; traffic: Traffic }): ReactNode {
  return (
    <div className="card connection-traffic">
      <h3>{title}</h3>
      <strong className="connection-count">{traffic.lastDay}</strong>
      <small className="muted">nas últimas 24 h{traffic.lastAt ? ` · última ${formatDateTime(traffic.lastAt)}` : ''}</small>
    </div>
  );
}

// Where the line stands: test mode (nothing leaves for Meta) or the real connection, with what is configured and the last day's traffic. No secret is shown.
export function WhatsAppConnectionPage(): ReactNode {
  const toast = useToast();
  const connection = useResource(() => request<Connection>('/whatsapp/connection'), []);
  const data = connection.data;

  async function handleCopy(text: string): Promise<void> {
    await navigator.clipboard.writeText(text);
    toast.success('Endereço copiado.');
  }

  return (
    <>
      <PageHeader title="Conexão" subtitle="Como o painel fala com o WhatsApp: estado da linha, o que está configurado e o movimento do dia." />
      {connection.isLoading && !data ? <LoadingState label="Carregando conexão…" /> : null}
      {connection.error && !data ? <ErrorState message={connection.error} onRetry={connection.reload} /> : null}
      {data ? (
        <div className="connection-grid">
          <section className="card connection-state" aria-label="Estado da linha">
            <div className="connection-head">
              <Icon name="plug" />
              <h3>Estado da linha</h3>
              <Chip tone={data.mode === 'simulator' ? 'amber' : 'green'}>{data.mode === 'simulator' ? 'Modo de teste' : 'Conectado à Meta'}</Chip>
            </div>
            {data.mode === 'simulator' ? (
              <p>Nada sai para a Meta neste ambiente. Teste em <strong>Conversas → Novo contato de teste</strong>: o cliente de teste fala com o robô, manda fotos e PDFs, e tudo aparece em Documentos.</p>
            ) : (
              <>
                <ul className="connection-checks">
                  <CheckRow label={`Número da linha ${data.credentials?.phoneNumberId ?? ''}`.trim()} isOk={Boolean(data.credentials?.phoneNumberId)} />
                  <CheckRow label="Chave de envio" isOk={Boolean(data.credentials?.hasAccessToken)} />
                  <CheckRow label="Segredo do aplicativo (assinatura)" isOk={Boolean(data.credentials?.hasAppSecret)} />
                  <CheckRow label="Token de verificação do webhook" isOk={Boolean(data.credentials?.hasVerifyToken)} />
                </ul>
                {data.webhookUrl ? (
                  <div className="connection-webhook">
                    <label htmlFor="webhook-url">Endereço do webhook (cole no painel da Meta)</label>
                    <div className="connection-copy">
                      <input id="webhook-url" readOnly value={data.webhookUrl} />
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleCopy(data.webhookUrl ?? '')}><Icon name="copy" />Copiar</button>
                    </div>
                  </div>
                ) : null}
              </>
            )}
            {data.mode === 'meta' && data.isSimulatorEnabled ? (
              <p className="connection-simulator-note"><Chip tone="amber">Simulador de teste</Chip> WhatsApp real ligado + simulador de teste: contatos de teste (número com 0 na frente) falam só com o simulador e nunca saem para a Meta. Em produção o simulador não existe.</p>
            ) : null}
            <small className="muted">Versão da API da Meta: {data.apiVersion}</small>
          </section>
          <TrafficCard title="Recebidas" traffic={data.inbound} />
          <TrafficCard title="Enviadas" traffic={data.outbound} />
          <WhatsAppProfileSection />
          <EvolutionLinesSection />
          <section className="card connection-note" aria-label="Modelos aprovados pela Meta">
            <div className="connection-head"><Icon name="template" /><h3>Modelos aprovados pela Meta</h3><Chip tone="gray">Não usado</Chip></div>
            <p>Só são necessários para puxar conversa fora da janela de 24 h. O robô e a equipe respondem só dentro dela, então não há modelo para aprovar agora.</p>
          </section>
        </div>
      ) : null}
    </>
  );
}
