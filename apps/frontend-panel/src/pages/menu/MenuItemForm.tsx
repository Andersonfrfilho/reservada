// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';

import { createMenuItem, removeMenuItemPhoto, updateMenuItem, uploadMenuItemPhoto } from '@/api/catalogApi';
import { errorMessage } from '@/api/http';
import type { MenuItem, MenuItemInput } from '@/api/types';
import { centsToMasked, maskCurrencyInput, parseCurrencyInput } from '@/lib/format';
import { WEEKDAY_SHORT } from '@/lib/labels';
import { Field, Toggle } from '@/ui/Field';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

type MenuItemFormProps = { item?: MenuItem; categories: string[]; onClose: () => void; onSaved: () => void };
type Errors = Partial<Record<'category' | 'name' | 'price' | 'serve', string>>;

export function MenuItemForm({ item, categories, onClose, onSaved }: MenuItemFormProps): ReactNode {
  const toast = useToast();
  const [category, setCategory] = useState(item?.category ?? '');
  const [name, setName] = useState(item?.name ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [price, setPrice] = useState(item ? centsToMasked(item.priceCents) : '');
  const [isAvailable, setIsAvailable] = useState(item?.isAvailable ?? true);
  const [weekdays, setWeekdays] = useState<number[]>(item?.weekdays ?? [0, 1, 2, 3, 4, 5, 6]);
  const [serveFrom, setServeFrom] = useState(item?.serveFrom ?? '');
  const [serveUntil, setServeUntil] = useState(item?.serveUntil ?? '');
  const [position, setPosition] = useState(item?.position ?? 0);
  const [photoFile, setPhotoFile] = useState<File | undefined>(undefined);
  const [isPhotoRemoved, setIsPhotoRemoved] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [photoError, setPhotoError] = useState<string | undefined>(undefined);
  const [apiError, setApiError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const previewUrl = useMemo(() => (photoFile ? URL.createObjectURL(photoFile) : undefined), [photoFile]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
  const shownPhoto = previewUrl ?? (isPhotoRemoved ? null : item?.photoUrl ?? null);

  function handlePhotoChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!ALLOWED_PHOTO_TYPES.includes(file.type)) return setPhotoError('Use uma imagem JPEG, PNG ou WebP.');
    if (file.size > MAX_PHOTO_BYTES) return setPhotoError('A foto deve ter no máximo 2 MB.');
    setPhotoError(undefined);
    setPhotoFile(file);
    setIsPhotoRemoved(false);
  }

  function handleWeekdayToggle(day: number): void {
    setWeekdays((current) => (current.includes(day) ? current.filter((value) => value !== day) : [...current, day].sort()));
  }

  function validate(): Errors {
    const found: Errors = {};
    if (!category.trim()) found.category = 'Informe a categoria.';
    if (!name.trim()) found.name = 'Informe o nome do prato.';
    if (parseCurrencyInput(price) <= 0) found.price = 'Informe o preço.';
    if ((serveFrom && !serveUntil) || (!serveFrom && serveUntil)) found.serve = 'Preencha os dois horários ou deixe ambos vazios.';
    return found;
  }

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const input: MenuItemInput = {
      category: category.trim(), name: name.trim(), description: description.trim(), priceCents: parseCurrencyInput(price),
      isAvailable, weekdays, serveFrom: serveFrom || null, serveUntil: serveUntil || null, position,
    };
    setIsSaving(true);
    setApiError(undefined);
    try {
      const saved = item ? await updateMenuItem(item.id, input) : await createMenuItem(input);
      if (photoFile) await uploadMenuItemPhoto(saved.id, photoFile);
      else if (isPhotoRemoved && item?.photoUrl) await removeMenuItemPhoto(saved.id);
      toast.success(item ? 'Prato atualizado.' : 'Prato criado.');
      onSaved();
    } catch (caught) {
      setApiError(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal title={item ? 'Editar prato' : 'Novo prato'} onClose={onClose} isWide>
      <form onSubmit={(event) => void handleSubmit(event)} noValidate>
        <div className="photo-edit">
          {shownPhoto ? <img className="menu-photo" src={shownPhoto} alt="Prévia da foto do prato" /> : <span className="menu-photo muted">Sem foto</span>}
          <div className="stack">
            <label className="btn btn-secondary btn-small">Escolher foto<input type="file" accept={ALLOWED_PHOTO_TYPES.join(',')} hidden onChange={handlePhotoChange} /></label>
            {shownPhoto ? <button type="button" className="btn btn-secondary btn-small" onClick={() => { setPhotoFile(undefined); setIsPhotoRemoved(true); }}>Remover foto</button> : null}
            <small className="muted">JPEG, PNG ou WebP, até 2 MB.</small>
            {photoError ? <small className="field-error">{photoError}</small> : null}
          </div>
        </div>
        <div className="form-grid">
          <Field label="Categoria" error={errors.category}>
            {(props) => (<><input {...props} list="menu-categories" value={category} onChange={(event) => setCategory(event.target.value)} /><datalist id="menu-categories">{categories.map((entry) => <option key={entry} value={entry} />)}</datalist></>)}
          </Field>
          <Field label="Nome" error={errors.name}>{(props) => <input {...props} value={name} onChange={(event) => setName(event.target.value)} />}</Field>
          <div className="is-wide"><Field label="Descrição">{(props) => <textarea {...props} value={description} onChange={(event) => setDescription(event.target.value)} />}</Field></div>
          <Field label="Preço (R$)" error={errors.price}>{(props) => <input {...props} inputMode="numeric" placeholder="R$ 0,00" value={price} onChange={(event) => setPrice(maskCurrencyInput(event.target.value))} />}</Field>
          <Field label="Posição na categoria">{(props) => <input {...props} type="number" min={0} value={position} onChange={(event) => setPosition(Number(event.target.value))} />}</Field>
          <Field label="Servir a partir de">{(props) => <input {...props} type="time" value={serveFrom} onChange={(event) => setServeFrom(event.target.value)} />}</Field>
          <Field label="Servir até" error={errors.serve}>{(props) => <input {...props} type="time" value={serveUntil} onChange={(event) => setServeUntil(event.target.value)} />}</Field>
        </div>
        <fieldset className="field">
          <legend className="field-label">Dias em que é servido</legend>
          <div className="weekday-chips">
            {WEEKDAY_SHORT.map((label, day) => (
              <label key={label} className="choice-chip"><input type="checkbox" checked={weekdays.includes(day)} onChange={() => handleWeekdayToggle(day)} />{label}</label>
            ))}
          </div>
        </fieldset>
        <Toggle label="Disponível para pedido" isChecked={isAvailable} onChange={setIsAvailable} />
        {apiError ? <p className="form-error" role="alert">{apiError}</p> : null}
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={isSaving}>{isSaving ? 'Salvando…' : 'Salvar prato'}</button>
        </div>
      </form>
    </Modal>
  );
}
