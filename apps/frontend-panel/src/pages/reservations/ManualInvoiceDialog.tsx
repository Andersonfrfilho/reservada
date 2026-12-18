// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { Link } from 'react-router-dom';
import { useRef, useState, type ReactNode } from 'react';

import { ApiError, errorMessage } from '@/api/http';
import { getManualInvoiceSuggestion, issueManualInvoice, type ManualInvoiceSuggestion } from '@/api/invoicesApi';
import { useResource } from '@/hooks/useResource';
import { formatCents } from '@/lib/format';
import { Chip } from '@/ui/Chip';
import { Field, Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';
import { fieldErrorsOf } from '../company/bookingRulesDraft';
import { ManualInvoiceItem } from './ManualInvoiceItems';
import { balanceOf, canSubmitManual, createDraftItem, MANUAL_ITEMS_MAXIMUM, mapManualErrors, toApiItems, totalCents, validateItem, validateTakerDocument, type DraftItem } from './manualInvoiceDraft';
import { maskTakerDocument } from './takerDocumentMask';

type ManualInvoiceDialogProps = { readonly reservationId: string; readonly onClose: () => void; readonly onIssued: () => void };

function DialogSkeleton(): ReactNode {
  return <div className="skeleton-form manual-invoice-skeleton" aria-busy="true"><span className="skeleton is-line" /><span className="skeleton is-block" /><span className="skeleton is-block" /><span className="skeleton is-line" /><span className="skeleton is-line" /></div>;
}

function ManualInvoiceForm({ reservationId, suggestion, onClose, onIssued }: ManualInvoiceDialogProps & { readonly suggestion: ManualInvoiceSuggestion }): ReactNode {
  const toast = useToast();
  const nextKey = useRef(1);
  const [items, setItems] = useState<readonly DraftItem[]>(() => [createDraftItem({ key: 'item-0', description: suggestion.defaultDescription, unitCents: balanceOf(suggestion) })]);
  const [takerDocument, setTakerDocument] = useState('');
  const [isRealConfirmed, setIsRealConfirmed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [serverErrors, setServerErrors] = useState<Readonly<Record<string, string>> | undefined>(undefined);
  const [isTouched, setIsTouched] = useState(false);
  const [touchedKeys, setTouchedKeys] = useState<ReadonlySet<string>>(new Set());
  const [isTakerTouched, setIsTakerTouched] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const mapped = mapManualErrors(serverErrors);
  const isReal = suggestion.environment === 'producao';
  const canSubmit = canSubmitManual({ canIssue: suggestion.canIssue, environment: suggestion.environment, isRealConfirmed, items, takerDocument });

  function updateItem(next: DraftItem): void {
    setItems((current) => current.map((item) => (item.key === next.key ? next : item)));
    setServerErrors(undefined);
  }

  function touch(key: string): void {
    setTouchedKeys((current) => new Set(current).add(key));
  }

  function removeItem(key: string, index: number): void {
    setItems((current) => current.filter((candidate) => candidate.key !== key));
    window.setTimeout(() => {
      const fields = listRef.current?.querySelectorAll<HTMLInputElement>('.manual-invoice-item input[type="text"]:first-of-type');
      fields?.[Math.max(0, index - 1)]?.focus();
    }, 0);
  }

  function addItem(): void {
    setItems((current) => [...current, createDraftItem({ key: `item-${nextKey.current++}`, description: '', unitCents: 0 })]);
  }

  async function handleSubmit(): Promise<void> {
    setIsTouched(true);
    if (isBusy || !canSubmit) return;
    setIsBusy(true);
    setServerErrors(undefined);
    try {
      await issueManualInvoice({ reservationId, items: toApiItems(items), takerDocument, confirmProduction: isReal });
      toast.success(isReal ? 'Nota real enviada para emissão.' : 'Nota de teste enviada para emissão.');
      onIssued();
      onClose();
    } catch (caught) {
      const fields = caught instanceof ApiError ? fieldErrorsOf(caught) : undefined;
      if (fields) setServerErrors(fields);
      else toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="manual-invoice">
      <p className="manual-invoice-header">
        <span>Valor da reserva <strong>{formatCents(suggestion.reservationValueCents)}</strong> · já faturado <strong>{formatCents(suggestion.invoicedCents)}</strong></span>
        {suggestion.environment === null ? null : <Chip tone={isReal ? 'red' : 'gray'}>{isReal ? 'Produção' : 'Homologação'}</Chip>}
      </p>
      {!suggestion.canIssue ? <p className="field-error" role="alert">{suggestion.block ?? 'A emissão está bloqueada.'} <Link to="/empresa#fiscal">Abrir Empresa &gt; Fiscal</Link></p> : null}
      {isReal ? <p className="manual-invoice-warning" role="alert"><Icon name="alert" />Nota real, com valor fiscal.</p> : null}
      {mapped.general ? <p className="field-error" role="alert">{mapped.general}</p> : null}
      <fieldset className="manual-invoice-fields" disabled={!suggestion.canIssue}>
      <ul className="plain-list manual-invoice-items" ref={listRef}>
        {items.map((item, index) => (
          <ManualInvoiceItem key={item.key} item={item} position={index + 1} canRemove={items.length > 1} errors={{ ...(isTouched || touchedKeys.has(item.key) ? validateItem(item) : {}), ...mapped.items[index] }} onChange={updateItem} onTouch={touch} onRemove={() => removeItem(item.key, index)} />
        ))}
      </ul>
      <button type="button" className="btn btn-secondary" disabled={items.length >= MANUAL_ITEMS_MAXIMUM} onClick={addItem}><Icon name="plus" />Adicionar item</button>
      {items.length >= MANUAL_ITEMS_MAXIMUM ? <p className="muted" role="status">Máximo de {MANUAL_ITEMS_MAXIMUM} itens.</p> : null}
      <Field label="CPF ou CNPJ de quem recebe a nota" hint="Vazio usa o CPF da reserva." error={mapped.taker ?? (isTakerTouched ? validateTakerDocument(takerDocument) : undefined)}>
        {(props) => <input {...props} type="text" inputMode="numeric" maxLength={18} onBlur={() => setIsTakerTouched(true)} value={takerDocument} onChange={(event) => { setTakerDocument(maskTakerDocument(event.target.value)); setServerErrors(undefined); }} />}
      </Field>
      </fieldset>
      <p className="manual-invoice-total"><span>Total da nota</span><strong>{formatCents(totalCents(items))}</strong></p>
      {isReal ? <Toggle label="Confirmo que esta nota é real" isChecked={isRealConfirmed} onChange={setIsRealConfirmed} isDisabled={isBusy} /> : null}
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" disabled={isBusy} onClick={onClose}>Voltar</button>
        <button type="button" className="btn btn-primary" aria-busy={isBusy} disabled={isBusy || !canSubmit} onClick={() => void handleSubmit()}><Icon name="check" />{isBusy ? 'Emitindo…' : isReal ? 'Emitir nota real' : 'Emitir nota de teste'}</button>
      </div>
    </div>
  );
}

export function ManualInvoiceDialog(props: ManualInvoiceDialogProps): ReactNode {
  const suggestion = useResource(() => getManualInvoiceSuggestion(props.reservationId), [props.reservationId]);
  return (
    <Modal title="Emitir nota manual" onClose={props.onClose} isWide>
      {suggestion.data ? <ManualInvoiceForm {...props} suggestion={suggestion.data} /> : suggestion.error ? <p className="field-error" role="alert">{suggestion.error}</p> : <DialogSkeleton />}
    </Modal>
  );
}
