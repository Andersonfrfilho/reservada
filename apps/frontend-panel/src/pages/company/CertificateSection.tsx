// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { getCertificate, removeCertificate, uploadCertificate, type CertificateSummary } from '@/api/companyApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { maskCnpj } from '@/lib/cnpj';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Field } from '@/ui/Field';
import { FilePicker } from '@/ui/FilePicker';
import { Icon } from '@/ui/Icon';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

const ACCEPTED_TYPES = '.pfx,.p12,application/x-pkcs12';

function formatDate(isoInstant: string | undefined): string {
  return isoInstant ? new Date(isoInstant).toLocaleDateString('pt-BR') : '';
}

function StatusChip({ summary }: { readonly summary: CertificateSummary }): ReactNode {
  const days = summary.daysRemaining ?? 0;
  if (summary.status === 'expired') return <Chip tone="red"><Icon name="close" />Vencido</Chip>;
  if (summary.status === 'expiring') return <Chip tone="amber"><Icon name="clock" />Vence em {days} {days === 1 ? 'dia' : 'dias'}</Chip>;
  return <Chip tone="green"><Icon name="check" />Válido · {days} dias</Chip>;
}

function CertificateDetails({ summary }: { readonly summary: CertificateSummary }): ReactNode {
  return (
    <dl className="cert-facts">
      <div><dt>Titular</dt><dd>{summary.subjectName}</dd></div>
      {summary.subjectTaxId ? <div><dt>CNPJ do certificado</dt><dd>{maskCnpj(summary.subjectTaxId)}</dd></div> : null}
      <div><dt>Emitido por</dt><dd>{summary.issuerName}</dd></div>
      <div><dt>Validade</dt><dd>{formatDate(summary.validFrom)} a {formatDate(summary.validTo)}</dd></div>
      <div><dt>Enviado em</dt><dd>{formatDate(summary.uploadedAt)}</dd></div>
    </dl>
  );
}

type UploadFormProps = { readonly isBusy: boolean; readonly onSubmit: (params: { file: File; password: string }) => void; readonly onCancel?: () => void };

function UploadForm({ isBusy, onSubmit, onCancel }: UploadFormProps): ReactNode {
  const [file, setFile] = useState<File | undefined>(undefined);
  const [password, setPassword] = useState('');
  return (
    <form className="cert-upload" onSubmit={(event) => { event.preventDefault(); if (file) onSubmit({ file, password }); }}>
      <div className="cert-file">
        <FilePicker label={file ? 'Trocar arquivo' : 'Escolher arquivo'} ariaLabel="Escolher certificado .pfx ou .p12" accept={ACCEPTED_TYPES} isDisabled={isBusy} onPick={setFile} />
        <span className="muted">{file ? file.name : 'Nenhum arquivo escolhido (.pfx ou .p12)'}</span>
      </div>
      <Field label="Senha do certificado" hint="Usada só para abrir o arquivo; fica guardada cifrada e nunca volta para a tela.">
        {(props) => <input {...props} type="password" autoComplete="off" value={password} onChange={(event) => setPassword(event.target.value)} />}
      </Field>
      <div className="company-actions">
        {onCancel ? <button type="button" className="btn btn-secondary" disabled={isBusy} onClick={onCancel}>Cancelar</button> : null}
        <button type="submit" className="btn btn-primary" aria-busy={isBusy} disabled={isBusy || !file || password === ''}><Icon name="up" />{isBusy ? 'Enviando…' : 'Enviar certificado'}</button>
      </div>
    </form>
  );
}

export function CertificateSection(): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const resource = useResource(getCertificate, []);
  const [isBusy, setIsBusy] = useState(false);
  const [isReplacing, setIsReplacing] = useState(false);
  const summary = resource.data;

  async function handleChange(action: () => Promise<CertificateSummary>, successMessage: string): Promise<void> {
    setIsBusy(true);
    try {
      resource.setData(await action());
      setIsReplacing(false);
      toast.success(successMessage);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRemove(): Promise<void> {
    const isConfirmed = await confirm({ title: 'Remover certificado?', message: 'O arquivo e a senha guardados serão apagados. Para emitir notas fiscais será preciso enviar de novo.', confirmLabel: 'Remover', isDestructive: true });
    if (isConfirmed) await handleChange(removeCertificate, 'Certificado removido.');
  }

  if (resource.isLoading && !summary) return <LoadingState />;
  if (resource.error && !summary) return <ErrorState message={resource.error} onRetry={resource.reload} />;

  return (
    <section className="card company-card" aria-labelledby="company-certificate">
      <h2 id="company-certificate">Certificado digital A1</h2>
      <p className="hint">Usado para emitir nota fiscal de serviço (NFS-e), que chega em um pacote futuro. Por ora ele só fica guardado e conferido.</p>
      {summary?.hasCertificate ? (
        <>
          <div className="cert-status">
            <StatusChip summary={summary} />
            {summary.matchesCompanyTaxId === false ? <Chip tone="amber"><Icon name="activity" />CNPJ diferente do cadastro</Chip> : null}
          </div>
          <CertificateDetails summary={summary} />
          {isReplacing ? (
            <UploadForm isBusy={isBusy} onCancel={() => setIsReplacing(false)} onSubmit={(params) => void handleChange(() => uploadCertificate(params), 'Certificado trocado.')} />
          ) : (
            <div className="company-actions">
              <button type="button" className="btn btn-danger btn-small" disabled={isBusy} onClick={() => void handleRemove()}><Icon name="trash" />Remover</button>
              <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={() => setIsReplacing(true)}><Icon name="up" />Trocar certificado</button>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="cert-status"><Chip tone="gray">Nenhum certificado enviado</Chip></div>
          <UploadForm isBusy={isBusy} onSubmit={(params) => void handleChange(() => uploadCertificate(params), 'Certificado enviado e conferido.')} />
        </>
      )}
    </section>
  );
}
