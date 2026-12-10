// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { fetchFiscalSettings, saveFiscalSettings, type FiscalSettingsInput } from '@/api/fiscalApi';
import { useResource } from '@/hooks/useResource';
import { Field, Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

function parseRate(text: string): number {
  const value = Number(text.replace(',', '.'));
  return Number.isFinite(value) ? Math.min(Math.max(value, 0), 5) : 0;
}

// How the company's NFS-e is issued through its Asaas account: the municipal service on the note, the ISS and whether a paid stay issues it by itself.
// The city, certificate and company data live in the Asaas account (Configurações > Informações fiscais); this only says what goes on each note.
export function FiscalSettingsSection(): ReactNode {
  const toast = useToast();
  const resource = useResource(fetchFiscalSettings, []);
  const [draft, setDraft] = useState<FiscalSettingsInput | undefined>(undefined);
  const [rateText, setRateText] = useState('0');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!resource.data) return;
    const { isReady: _isReady, ...input } = resource.data;
    setDraft(input);
    setRateText(String(input.issRate).replace('.', ','));
  }, [resource.data]);

  if (resource.error && !resource.data) return <ErrorState message={resource.error} onRetry={resource.reload} />;
  if (!draft) return <LoadingState />;

  const change = (patch: Partial<FiscalSettingsInput>): void => { setDraft({ ...draft, ...patch }); setError(undefined); };

  async function handleSave(): Promise<void> {
    if (!draft) return;
    setIsSaving(true);
    try {
      resource.setData(await saveFiscalSettings({ ...draft, issRate: parseRate(rateText) }));
      toast.success('Nota fiscal salva.');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="card company-card" aria-labelledby="company-fiscal">
      <h2 id="company-fiscal">Nota fiscal de serviço (NFS-e)</h2>
      <p className="hint">A nota sai pela conta do Asaas, ligada a cada pagamento da estadia (a caução não gera nota). Antes, no Asaas, preencha Configurações &gt; Informações fiscais (cidade, inscrição municipal, regime e o acesso à prefeitura). Aqui você diz o que vai em cada nota.</p>
      <div className="form-grid">
        <Field label="Código do serviço na prefeitura" hint="Como a prefeitura chama o serviço (ex.: 9.01)">
          {(props) => <input {...props} maxLength={20} autoComplete="off" value={draft.municipalServiceCode} onChange={(event) => change({ municipalServiceCode: event.target.value })} />}
        </Field>
        <Field label="Nome do serviço">
          {(props) => <input {...props} maxLength={200} autoComplete="off" value={draft.municipalServiceName} onChange={(event) => change({ municipalServiceName: event.target.value })} />}
        </Field>
        <div className="is-wide">
          <Field label="Descrição que sai na nota">
            {(props) => <input {...props} maxLength={500} autoComplete="off" value={draft.serviceDescription} onChange={(event) => change({ serviceDescription: event.target.value })} />}
          </Field>
        </div>
        <Field label="CNAE">
          {(props) => <input {...props} maxLength={10} inputMode="numeric" autoComplete="off" value={draft.cnae} onChange={(event) => change({ cnae: event.target.value })} />}
        </Field>
        <Field label="ISS (%)" hint="Alíquota do município, de 0 a 5">
          {(props) => <input {...props} inputMode="decimal" autoComplete="off" value={rateText} onChange={(event) => { setRateText(event.target.value); setError(undefined); }} />}
        </Field>
      </div>
      <Toggle label="Optante pelo Simples Nacional" isChecked={draft.isSimplesNacional} onChange={(isSimplesNacional) => change({ isSimplesNacional })} />
      <Toggle label="ISS retido pelo tomador" isChecked={draft.isIssRetained} onChange={(isIssRetained) => change({ isIssRetained })} />
      <Toggle label="Emitir a nota sozinha quando o pagamento é recebido" isChecked={draft.isAutoIssueEnabled} onChange={(isAutoIssueEnabled) => change({ isAutoIssueEnabled })} />
      {error ? <p className="field-error" role="alert">{error}</p> : null}
      <div className="company-actions">
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving} onClick={() => void handleSave()}><Icon name="check" />{isSaving ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </section>
  );
}
