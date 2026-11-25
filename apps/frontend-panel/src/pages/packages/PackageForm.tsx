// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { createPackage, updatePackage } from '@/api/catalogApi';
import { errorMessage } from '@/api/http';
import type { PackageCategory, PackageInput, ServicePackage } from '@/api/types';
import { centsToMasked, maskCurrencyInput, parseCurrencyInput } from '@/lib/format';
import { Field, Toggle } from '@/ui/Field';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';

type PackageFormProps = { item?: ServicePackage; defaultCategory: PackageCategory; onClose: () => void; onSaved: () => void };

export function PackageForm({ item, defaultCategory, onClose, onSaved }: PackageFormProps): ReactNode {
  const toast = useToast();
  const [category, setCategory] = useState<PackageCategory>(item?.category ?? defaultCategory);
  const [name, setName] = useState(item?.name ?? '');
  const [isOnRequest, setIsOnRequest] = useState(item ? item.priceCents === null : false);
  const [price, setPrice] = useState(item?.priceCents != null ? centsToMasked(item.priceCents) : '');
  const [priceNote, setPriceNote] = useState(item?.priceNote ?? '');
  const [includes, setIncludes] = useState(item?.includes ?? '');
  const [capacity, setCapacity] = useState(item?.capacity ?? '');
  const [notes, setNotes] = useState(item?.notes ?? '');
  const [position, setPosition] = useState(item?.position ?? 0);
  const [isPaused, setIsPaused] = useState(item?.isPaused ?? false);
  const [errors, setErrors] = useState<{ name?: string; price?: string }>({});
  const [apiError, setApiError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    const found: { name?: string; price?: string } = {};
    if (!name.trim()) found.name = 'Informe o nome do pacote.';
    if (!isOnRequest && parseCurrencyInput(price) <= 0) found.price = 'Informe o preço ou marque “Sob consulta”.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const input: PackageInput = {
      category, name: name.trim(), priceCents: isOnRequest ? null : parseCurrencyInput(price), priceNote: priceNote.trim(),
      includes: includes.trim(), capacity: capacity.trim(), notes: notes.trim(), position, isPaused,
    };
    setIsSaving(true);
    setApiError(undefined);
    try {
      if (item) await updatePackage(item.id, input);
      else await createPackage(input);
      toast.success(item ? 'Pacote atualizado.' : 'Pacote criado.');
      onSaved();
    } catch (caught) {
      setApiError(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal title={item ? 'Editar pacote' : 'Novo pacote'} onClose={onClose} isWide>
      <form onSubmit={(event) => void handleSubmit(event)} noValidate>
        <div className="form-grid">
          <Field label="Categoria">
            {(props) => (
              <select {...props} value={category} onChange={(event) => setCategory(event.target.value as PackageCategory)}>
                <option value="lodging">Hospedagem</option><option value="event">Eventos</option>
              </select>
            )}
          </Field>
          <Field label="Nome" error={errors.name}>{(props) => <input {...props} value={name} onChange={(event) => setName(event.target.value)} />}</Field>
          <div className="is-wide"><Toggle label="Sob consulta (sem preço fixo)" isChecked={isOnRequest} onChange={setIsOnRequest} /></div>
          <Field label="Preço (R$)" error={errors.price}>
            {(props) => <input {...props} inputMode="numeric" disabled={isOnRequest} placeholder={isOnRequest ? 'Sob consulta' : 'R$ 0,00'} value={isOnRequest ? '' : price} onChange={(event) => setPrice(maskCurrencyInput(event.target.value))} />}
          </Field>
          <Field label="Observação do preço" hint="Ex.: por pessoa, por diária.">{(props) => <input {...props} value={priceNote} onChange={(event) => setPriceNote(event.target.value)} />}</Field>
          <div className="is-wide"><Field label="O que inclui" hint="Um item por linha.">{(props) => <textarea {...props} value={includes} onChange={(event) => setIncludes(event.target.value)} />}</Field></div>
          <Field label="Capacidade">{(props) => <input {...props} value={capacity} placeholder="Ex.: até 6 pessoas" onChange={(event) => setCapacity(event.target.value)} />}</Field>
          <Field label="Posição na lista">{(props) => <input {...props} type="number" min={0} value={position} onChange={(event) => setPosition(Number(event.target.value))} />}</Field>
          <div className="is-wide"><Field label="Observações">{(props) => <textarea {...props} value={notes} onChange={(event) => setNotes(event.target.value)} />}</Field></div>
        </div>
        <Toggle label="Pausado (o robô não oferece)" isChecked={isPaused} onChange={setIsPaused} />
        {apiError ? <p className="form-error" role="alert">{apiError}</p> : null}
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={isSaving}>{isSaving ? 'Salvando…' : 'Salvar pacote'}</button>
        </div>
      </form>
    </Modal>
  );
}
