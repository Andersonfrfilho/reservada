// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { serviceInvoicesApi, type FiscalSettings, type FiscalSettingsView, type MunicipalOptions } from '@/api/serviceInvoicesApi';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { Chip } from '@/ui/Chip';
import { Field, Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

const AUTHENTICATION_LABEL: Readonly<Record<string, string>> = { CERTIFICATE: 'Certificado digital A1', USER_AND_PASSWORD: 'Usuário e senha da prefeitura', TOKEN: 'Token da prefeitura' };
const HELP_KEYS = ['municipalInscriptionHelp', 'municipalServiceCodeHelp', 'digitalCertificateHelp', 'specialTaxRegimeHelp'] as const;

function toInput(view: FiscalSettingsView): FiscalSettings {
  const { isReadyToIssue: _ready, providerSyncedAt: _synced, ...input } = view;
  return input;
}

function CityRequirements({ options }: { readonly options: MunicipalOptions }): ReactNode {
  const authentication = typeof options['authenticationType'] === 'string' ? AUTHENTICATION_LABEL[options['authenticationType']] ?? options['authenticationType'] : 'Não informado';
  const helps = HELP_KEYS.map((key) => options[key]).filter((text): text is string => typeof text === 'string' && text !== '');
  return (
    <div className="fiscal-city">
      <p><strong>A prefeitura autentica por:</strong> {authentication}{options['supportsCancellation'] === false ? ' · não aceita cancelamento pela integração' : ''}</p>
      {helps.map((text) => <p key={text} className="hint">{text}</p>)}
    </div>
  );
}

// Empresa > Pagamento > Nota fiscal: what goes on every NFS-e and the one-time registration of the company at the Asaas (municipal registration and CNPJ come from Identificação).
export function FiscalSettingsSection(): ReactNode {
  const toast = useToast();
  const resource = useResource(() => serviceInvoicesApi.settings(), []);
  const [draft, setDraft] = useState<FiscalSettings | undefined>(undefined);
  const [options, setOptions] = useState<MunicipalOptions | undefined>(undefined);
  const [busy, setBusy] = useState<'save' | 'register' | 'options' | undefined>(undefined);
  const view = resource.data;
  const form = draft ?? (view ? toInput(view) : undefined);

  function change(patch: Partial<FiscalSettings>): void {
    if (form) setDraft({ ...form, ...patch });
  }

  async function run(kind: 'save' | 'register' | 'options', work: () => Promise<void>): Promise<void> {
    setBusy(kind);
    try {
      await work();
    } catch (error: unknown) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(undefined);
    }
  }

  function handleSave(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!form) return;
    void run('save', async () => { await serviceInvoicesApi.saveSettings(form); setDraft(undefined); resource.reload(); toast.success('Dados da nota salvos.'); });
  }

  if (resource.isLoading && !view) return <LoadingState label="Carregando nota fiscal…" />;
  if (resource.error && !view) return <ErrorState message={resource.error} onRetry={resource.reload} />;
  if (!view || !form) return null;
  return (
    <section className="card company-card" aria-labelledby="company-fiscal">
      <h2 id="company-fiscal">Nota fiscal (NFS-e)</h2>
      <p className="hint">A nota sai pela conta do Asaas, pelo emissor da prefeitura. O CNPJ e a inscrição municipal vêm de Identificação; o certificado, da aba Certificado.</p>
      <p>{view.isReadyToIssue
        ? <Chip tone="green"><Icon name="check" />Pronta para emitir · enviada ao Asaas em {formatDateTime(view.providerSyncedAt ?? '')}</Chip>
        : <Chip tone="amber"><Icon name="clock" />Falta configurar: preencha, salve e envie ao Asaas</Chip>}</p>
      <form className="fiscal-form" onSubmit={handleSave}>
        <div className="fiscal-grid">
          <Field label="Código do serviço" hint="Do Emissor Nacional ou do contador (hospedagem costuma ser 09.01).">
            {(props) => <input {...props} value={form.municipalServiceCode} maxLength={20} onChange={(event) => change({ municipalServiceCode: event.target.value })} />}
          </Field>
          <Field label="Nome do serviço">
            {(props) => <input {...props} value={form.municipalServiceName} maxLength={200} onChange={(event) => change({ municipalServiceName: event.target.value })} />}
          </Field>
          <Field label="CNAE" hint="7 dígitos, só números.">
            {(props) => <input {...props} inputMode="numeric" value={form.cnae} maxLength={7} onChange={(event) => change({ cnae: event.target.value.replace(/\D/g, '') })} />}
          </Field>
          <Field label="Alíquota do ISS (%)" hint="De 0 a 5.">
            {(props) => <input {...props} inputMode="decimal" value={String(form.issRate)} onChange={(event) => change({ issRate: Math.min(5, Math.max(0, Number(event.target.value.replace(',', '.')) || 0)) })} />}
          </Field>
        </div>
        <Field label="Descrição na nota" hint="Vai em toda nota. O código e as datas da reserva entram sozinhos; nome e documento do hóspede, nunca.">
          {(props) => <textarea {...props} rows={2} value={form.serviceDescription} maxLength={500} onChange={(event) => change({ serviceDescription: event.target.value })} />}
        </Field>
        <Toggle label="Optante pelo Simples Nacional" isChecked={form.isSimplesNacional} onChange={(isSimplesNacional) => change({ isSimplesNacional })} />
        <Toggle label="ISS retido pelo tomador" isChecked={form.isIssRetained} onChange={(isIssRetained) => change({ isIssRetained })} />
        <Toggle label="Emitir a nota sozinho quando o pagamento for recebido" isChecked={form.isAutoIssueEnabled} onChange={(isAutoIssueEnabled) => change({ isAutoIssueEnabled })} />
        <details className="fiscal-reform">
          <summary>Reforma tributária (IBS/CBS)</summary>
          <p className="hint">Exigidos pela prefeitura nas datas da reforma (Simples Nacional a partir de 01/01/2027). Preencha com o contador; vazio não é enviado.</p>
          <div className="fiscal-grid">
            <Field label="Código NBS">{(props) => <input {...props} value={form.nbsCode} maxLength={20} onChange={(event) => change({ nbsCode: event.target.value })} />}</Field>
            <Field label="Situação tributária">{(props) => <input {...props} value={form.taxSituationCode} maxLength={10} onChange={(event) => change({ taxSituationCode: event.target.value })} />}</Field>
            <Field label="Classificação tributária">{(props) => <input {...props} value={form.taxClassificationCode} maxLength={20} onChange={(event) => change({ taxClassificationCode: event.target.value })} />}</Field>
            <Field label="Indicador da operação">{(props) => <input {...props} value={form.operationIndicatorCode} maxLength={20} onChange={(event) => change({ operationIndicatorCode: event.target.value })} />}</Field>
          </div>
        </details>
        <div className="company-actions">
          <button type="button" className="btn btn-secondary" disabled={busy !== undefined} onClick={() => void run('options', async () => setOptions(await serviceInvoicesApi.municipalOptions()))}>
            <Icon name="search" />{busy === 'options' ? 'Consultando…' : 'Ver o que a prefeitura pede'}
          </button>
          <button type="button" className="btn btn-secondary" disabled={busy !== undefined || draft !== undefined} onClick={() => void run('register', async () => { await serviceInvoicesApi.register({}); resource.reload(); toast.success('Dados fiscais enviados ao Asaas.'); })}>
            <Icon name="up" />{busy === 'register' ? 'Enviando…' : 'Enviar dados ao Asaas'}
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy !== undefined || draft === undefined}><Icon name="check" />{busy === 'save' ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
      {options ? <CityRequirements options={options} /> : null}
    </section>
  );
}
