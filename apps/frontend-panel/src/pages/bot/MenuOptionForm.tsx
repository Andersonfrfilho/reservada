// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { createMenuOption, updateMenuOption } from '@/api/botApi';
import { errorMessage } from '@/api/http';
import type { MenuAction, MenuOption, MenuOptionInput } from '@/api/types';
import { MENU_ACTION_LABEL } from '@/lib/labels';
import { Field, Toggle } from '@/ui/Field';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';

const TITLE_MAX = 24;
const DESCRIPTION_MAX = 72;

type MenuOptionFormProps = { option?: MenuOption; nextPosition: number; onClose: () => void; onSaved: () => void };

export function MenuOptionForm({ option, nextPosition, onClose, onSaved }: MenuOptionFormProps): ReactNode {
  const toast = useToast();
  const [title, setTitle] = useState(option?.title ?? '');
  const [description, setDescription] = useState(option?.description ?? '');
  const [action, setAction] = useState<MenuAction>(option?.action ?? 'faq');
  const [replyText, setReplyText] = useState(option?.replyText ?? '');
  const [isPaused, setIsPaused] = useState(option?.isPaused ?? false);
  const [errors, setErrors] = useState<{ title?: string; replyText?: string }>({});
  const [apiError, setApiError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    const found: { title?: string; replyText?: string } = {};
    if (!title.trim()) found.title = 'Informe o título.';
    if (action === 'text_reply' && !replyText.trim()) found.replyText = 'Escreva a resposta que o robô vai enviar.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const input: MenuOptionInput = {
      title: title.trim(), description: description.trim(), action, replyText: action === 'text_reply' ? replyText.trim() : '',
      position: option?.position ?? nextPosition, isPaused,
    };
    setIsSaving(true);
    setApiError(undefined);
    try {
      if (option) await updateMenuOption(option.id, input);
      else await createMenuOption(input);
      toast.success('Opção salva.');
      onSaved();
    } catch (caught) {
      setApiError(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal title={option ? 'Editar opção do menu' : 'Nova opção do menu'} onClose={onClose}>
      <form onSubmit={(event) => void handleSubmit(event)} noValidate>
        <Field label="Título" error={errors.title}>
          {(props) => (<><input {...props} maxLength={TITLE_MAX} value={title} onChange={(event) => setTitle(event.target.value)} /><span className="counter">{title.length}/{TITLE_MAX}</span></>)}
        </Field>
        <Field label="Descrição (opcional)">
          {(props) => (<><input {...props} maxLength={DESCRIPTION_MAX} value={description} onChange={(event) => setDescription(event.target.value)} /><span className="counter">{description.length}/{DESCRIPTION_MAX}</span></>)}
        </Field>
        <Field label="O que acontece ao escolher">
          {(props) => (
            <select {...props} value={action} onChange={(event) => setAction(event.target.value as MenuAction)}>
              {Object.entries(MENU_ACTION_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          )}
        </Field>
        {action === 'text_reply' ? (
          <Field label="Resposta de texto" error={errors.replyText}>
            {(props) => <textarea {...props} value={replyText} onChange={(event) => setReplyText(event.target.value)} />}
          </Field>
        ) : null}
        <Toggle label="Pausada (não aparece no menu)" isChecked={isPaused} onChange={setIsPaused} />
        {apiError ? <p className="form-error" role="alert">{apiError}</p> : null}
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={isSaving}>{isSaving ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
    </Modal>
  );
}
