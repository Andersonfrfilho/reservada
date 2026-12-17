// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { ApiError, errorMessage } from '@/api/http';
import { getFiscalSettings, saveFiscalSettings, testFiscalConnection, type FiscalEnvironment, type FiscalSettings, type FiscalSettingsInput } from '@/api/invoicesApi';
import { useResource } from '@/hooks/useResource';
import { checkDpsNumber, checkIbsCbs, describeBlock, dpsNumberHint, serverFieldErrors, type IbsCbsErrors } from './fiscalDps';
import { Chip } from '@/ui/Chip';
import { Field, Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { SelectMenu } from '@/ui/SelectMenu';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

const ENVIRONMENT_OPTIONS = [{ id: 'homologacao', label: 'Homologação (sem valor fiscal)' }, { id: 'producao', label: 'Produção (valor fiscal)' }];
const SIMPLES_OPTIONS = [{ id: '1', label: 'Não optante pelo Simples Nacional' }, { id: '2', label: 'Optante: MEI' }, { id: '3', label: 'Optante: ME ou EPP' }];
const REGIME_OPTIONS = [{ id: '1', label: 'Federal e municipal pelo Simples' }, { id: '2', label: 'Federal pelo Simples; ISSQN fora' }, { id: '3', label: 'Federal e municipal fora do Simples' }];
const FINAL_CONSUMER_OPTIONS = [{ id: '', label: 'Escolha (informado pelo contador)' }, { id: '0', label: '0 - Não' }, { id: '1', label: '1 - Sim' }];
const ACCOUNTANT_HINT = 'Informado pelo contador.';
const MISSING_LABEL: Readonly<Record<string, string>> = {
  municipalityIbgeCode: 'código IBGE do município', nationalTaxCode: 'código de tributação nacional', serviceDescription: 'descrição do serviço',
  nbsCode: 'NBS (obrigatório com o grupo IBS/CBS; código da sua atividade, confirmado com o contador)', operationIndicatorCode: 'indicador de operação do IBS/CBS (cIndOp)',
  taxSituationCode: 'CST do IBS/CBS', taxClassificationCode: 'classificação tributária do IBS/CBS (cClassTrib)', finalConsumerIndicator: 'consumidor final do IBS/CBS (indFinal)',
};
const IBS_CBS_REQUIRED_HINT = `${ACCOUNTANT_HINT} Obrigatório em homologação com o grupo IBS/CBS; sem ele a nota não sai.`;

type Draft = FiscalSettingsInput;

function toDraft(settings: FiscalSettings): Draft {
  const { isProductionConfirmed: _confirmed, hasCertificate: _certificate, missing: _missing, canIssue: _canIssue, block: _block, ...input } = settings as FiscalSettings & { productionConfirmedAt?: unknown };
  const { productionConfirmedAt: _at, upcomingDpsNumber: _upcoming, ...rest } = input as Draft & { productionConfirmedAt?: unknown; upcomingDpsNumber?: unknown };
  return rest;
}

type SelectFieldProps = { readonly id: string; readonly label: string; readonly options: readonly { readonly id: string; readonly label: string }[]; readonly value: string; readonly onChange: (value: string) => void };

function SelectField({ id, label, options, value, onChange }: SelectFieldProps): ReactNode {
  return <div className="field"><span className="field-label">{label}</span><SelectMenu id={id} label={label} options={options} value={value} onChange={onChange} /></div>;
}

function TextInput({ label, hint, error, value, maxLength, onChange }: { readonly label: string; readonly hint?: string; readonly error?: string | undefined; readonly value: string; readonly maxLength: number; readonly onChange: (value: string) => void }): ReactNode {
  return <Field label={label} {...(hint ? { hint } : {})} {...(error ? { error } : {})}>{(props) => <input {...props} type="text" inputMode="text" maxLength={maxLength} value={value} onChange={(event) => onChange(event.target.value)} />}</Field>;
}

// The NFS-e Nacional of the company: where the service is taxed and how. Nothing is issued while the switch is off or a field is missing; production needs the owner's explicit OK.
export function FiscalSection(): ReactNode {
  const resource = useResource(getFiscalSettings, []);
  const toast = useToast();
  const [draft, setDraft] = useState<Draft | undefined>(undefined);
  const [dpsRaw, setDpsRaw] = useState<string | undefined>(undefined);
  const [isProductionAcknowledged, setIsProductionAcknowledged] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [serverErrors, setServerErrors] = useState<IbsCbsErrors>({});
  useEffect(() => { if (resource.data) setDraft(toDraft(resource.data)); }, [resource.data]);

  if (resource.error) return <ErrorState message={resource.error} onRetry={resource.reload} />;
  if (!resource.data || !draft) return <div className="fiscal-loading"><LoadingState rows={4} /></div>;
  const settings = resource.data;
  const isMovingToProduction = draft.environment === 'producao' && !settings.isProductionConfirmed;
  const dpsRawValue = dpsRaw ?? String(settings.upcomingDpsNumber);
  const dpsCheck = checkDpsNumber({ raw: dpsRawValue, upcoming: settings.upcomingDpsNumber });
  const blockText = describeBlock(settings.block);
  const ibsCbsErrors = checkIbsCbs(draft);
  const hasIbsCbsError = Object.keys(ibsCbsErrors).length > 0;
  const change = (patch: Partial<Draft>): void => { setServerErrors({}); setDraft({ ...draft, ...patch }); };

  async function handleSave(): Promise<void> {
    if (!draft || dpsCheck.error || hasIbsCbsError) return;
    setIsSaving(true);
    setServerErrors({});
    try {
      resource.setData(await saveFiscalSettings({ ...draft, ...(dpsCheck.nextDpsNumber !== undefined ? { nextDpsNumber: dpsCheck.nextDpsNumber } : {}), ...(isMovingToProduction ? { confirmProduction: isProductionAcknowledged } : {}) }));
      setDpsRaw(undefined);
      toast.success('Dados fiscais salvos.');
    } catch (caught) {
      const fieldErrors = caught instanceof ApiError ? serverFieldErrors(caught.details) : {};
      setServerErrors(fieldErrors);
      if (!fieldErrors.operationIndicatorCode && !fieldErrors.taxSituationCode && !fieldErrors.taxClassificationCode) toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleTest(): Promise<void> {
    setIsTesting(true);
    try {
      const outcome = await testFiscalConnection();
      if (outcome.ok) toast.success(outcome.message); else toast.error(outcome.message);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsTesting(false);
    }
  }

  return (
    <section className="card company-card" aria-labelledby="company-fiscal">
      <h2 id="company-fiscal">Nota fiscal (NFS-e Nacional)</h2>
      <p className="muted">Cada pagamento de hospedagem confirmado gera a nota no padrão nacional, com o certificado A1 da empresa, e o hóspede recebe o PDF e o XML por e-mail. Os dados abaixo são da empresa: confira com o contador.</p>
      <p className="payment-state">
        {settings.canIssue ? <Chip tone="green"><Icon name="check" />Pronto para emitir</Chip> : <Chip tone="amber"><Icon name="alert" />Não emite agora</Chip>}
        {!settings.hasCertificate ? <Chip tone="red"><Icon name="close" />Sem certificado válido (aba Certificado)</Chip> : null}
        {settings.missing.length > 0 ? <span className="muted">Falta: {settings.missing.map((field) => MISSING_LABEL[field] ?? field).join(', ')}.</span> : null}
      </p>
      {blockText ? <p className="muted fiscal-block-note" role="status">{blockText}</p> : null}
      <Toggle label="Emitir a nota automaticamente a cada pagamento" isChecked={draft.isAutoIssueEnabled} onChange={(isChecked) => change({ isAutoIssueEnabled: isChecked })} />
      <SelectField id="fiscal-environment" label="Ambiente" options={ENVIRONMENT_OPTIONS} value={draft.environment} onChange={(value) => change({ environment: value as FiscalEnvironment })} />
      {isMovingToProduction ? <Toggle label="Entendo que em produção as notas passam a ter valor fiscal" isChecked={isProductionAcknowledged} onChange={setIsProductionAcknowledged} /> : null}
      <TextInput label="Código IBGE do município (7 dígitos)" value={draft.municipalityIbgeCode} maxLength={7} onChange={(value) => change({ municipalityIbgeCode: value.replace(/\D/gu, '') })} />
      <SelectField id="fiscal-simples" label="Situação no Simples Nacional" options={SIMPLES_OPTIONS} value={draft.simplesOption} onChange={(value) => change({ simplesOption: value as Draft['simplesOption'] })} />
      {draft.simplesOption === '3' ? <SelectField id="fiscal-regime" label="Regime de apuração (ME/EPP)" options={REGIME_OPTIONS} value={draft.simplesRegime} onChange={(value) => change({ simplesRegime: value as Draft['simplesRegime'] })} /> : null}
      <TextInput label="Código de tributação nacional (6 dígitos)" hint="Confirme com o contador o código que vale para hospedagem no seu município." value={draft.nationalTaxCode} maxLength={6} onChange={(value) => change({ nationalTaxCode: value.replace(/\D/gu, '') })} />
      <Toggle label="Enviar o grupo IBS/CBS da reforma tributária (homologação)" isChecked={draft.isIbsCbsGroupSent} onChange={(isChecked) => change({ isIbsCbsGroupSent: isChecked })} />
      {draft.isIbsCbsGroupSent ? (
        <>
          <TextInput label="NBS (9 dígitos)" hint="Obrigatório com o grupo IBS/CBS; em produção não vai na nota. O código da sua atividade vem do contador; ex.: 105011900 existe na tabela, confirme com o contador." value={draft.nbsCode} maxLength={9} onChange={(value) => change({ nbsCode: value.replace(/\D/gu, '') })} />
          <TextInput label="Indicador de operação do IBS/CBS (cIndOp, 6 dígitos)" hint={IBS_CBS_REQUIRED_HINT} error={ibsCbsErrors.operationIndicatorCode ?? serverErrors.operationIndicatorCode} value={draft.operationIndicatorCode} maxLength={6} onChange={(value) => change({ operationIndicatorCode: value.replace(/\D/gu, '') })} />
          <TextInput label="CST do IBS/CBS (3 dígitos)" hint={IBS_CBS_REQUIRED_HINT} error={ibsCbsErrors.taxSituationCode ?? serverErrors.taxSituationCode} value={draft.taxSituationCode} maxLength={3} onChange={(value) => change({ taxSituationCode: value.replace(/\D/gu, '') })} />
          <TextInput label="Classificação tributária (cClassTrib, 6 dígitos)" hint={IBS_CBS_REQUIRED_HINT} error={ibsCbsErrors.taxClassificationCode ?? serverErrors.taxClassificationCode} value={draft.taxClassificationCode} maxLength={6} onChange={(value) => change({ taxClassificationCode: value.replace(/\D/gu, '') })} />
          <SelectField id="fiscal-final-consumer" label="Consumidor final (indFinal)" options={FINAL_CONSUMER_OPTIONS} value={draft.finalConsumerIndicator} onChange={(value) => change({ finalConsumerIndicator: value as Draft['finalConsumerIndicator'] })} />
        </>
      ) : <p className="muted">A nota sai sem o grupo IBS/CBS; os códigos da reforma e o NBS não são pedidos.</p>}
      <TextInput label="Código de tributação municipal (opcional)" value={draft.municipalServiceCode} maxLength={20} onChange={(value) => change({ municipalServiceCode: value })} />
      <TextInput label="Descrição do serviço na nota" value={draft.serviceDescription} maxLength={500} onChange={(value) => change({ serviceDescription: value })} />
      <TextInput label="Série da DPS" value={draft.dpsSeries} maxLength={5} onChange={(value) => change({ dpsSeries: value.replace(/\D/gu, '') })} />
      <Field label="Próximo número da DPS" hint={dpsNumberHint({ raw: dpsRawValue, upcoming: settings.upcomingDpsNumber })} {...(dpsCheck.error ? { error: dpsCheck.error } : {})}>{(props) => <input {...props} type="text" inputMode="numeric" maxLength={15} placeholder={String(settings.upcomingDpsNumber)} value={dpsRawValue} onChange={(event) => setDpsRaw(event.target.value.replace(/\D/gu, ''))} onBlur={() => { if (dpsRawValue.trim() === '') setDpsRaw(undefined); }} />}</Field>
      <div className="action-row">
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving || Boolean(dpsCheck.error) || hasIbsCbsError || (isMovingToProduction && !isProductionAcknowledged)} onClick={() => void handleSave()}><Icon name="check" />{isSaving ? 'Salvando…' : 'Salvar dados fiscais'}</button>
        <button type="button" className="btn btn-secondary" aria-busy={isTesting} disabled={isTesting || draft.environment !== 'homologacao'} onClick={() => void handleTest()}><Icon name="check" />{isTesting ? 'Testando…' : 'Testar conexão (homologação)'}</button>
      </div>
    </section>
  );
}
