// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { createStaff, updateStaff } from '@/api/botApi';
import { ApiError, errorMessage } from '@/api/http';
import type { Role, StaffUser } from '@/api/types';
import { ROLE_LABEL } from '@/lib/labels';
import { Field } from '@/ui/Field';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';

export type StaffDialogMode = { kind: 'create' } | { kind: 'edit'; user: StaffUser } | { kind: 'password'; user: StaffUser };

const MIN_PASSWORD_LENGTH = 8;

function describeError(error: unknown): string {
  if (error instanceof ApiError && error.code === 'EMAIL_ALREADY_USED') return 'Já existe um usuário com este e-mail.';
  if (error instanceof ApiError && error.code === 'LAST_OWNER') return 'O sítio precisa ter ao menos um dono ativo. Defina outro dono antes de mudar este.';
  return errorMessage(error);
}

export function StaffDialog({ mode, onClose, onSaved }: { mode: StaffDialogMode; onClose: () => void; onSaved: () => void }): ReactNode {
  const toast = useToast();
  const user = mode.kind === 'create' ? undefined : mode.user;
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>(user?.role ?? 'front_desk');
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string }>({});
  const [apiError, setApiError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const title = mode.kind === 'create' ? 'Novo usuário' : mode.kind === 'edit' ? 'Editar usuário' : `Nova senha de ${mode.user.name}`;

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    const found: typeof errors = {};
    if (mode.kind !== 'password' && name.trim().length < 2) found.name = 'Informe o nome.';
    if (mode.kind === 'create' && !/^\S+@\S+\.\S+$/.test(email)) found.email = 'E-mail inválido.';
    if (mode.kind !== 'edit' && password.length < MIN_PASSWORD_LENGTH) found.password = `A senha precisa ter ao menos ${MIN_PASSWORD_LENGTH} caracteres.`;
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setIsSaving(true);
    setApiError(undefined);
    try {
      if (mode.kind === 'create') await createStaff({ name: name.trim(), email: email.trim(), password, role });
      else if (mode.kind === 'edit') await updateStaff(mode.user.id, { name: name.trim(), role });
      else await updateStaff(mode.user.id, { password });
      toast.success(mode.kind === 'create' ? 'Usuário criado.' : mode.kind === 'edit' ? 'Usuário atualizado.' : 'Senha redefinida.');
      onSaved();
    } catch (caught) {
      setApiError(describeError(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={(event) => void handleSubmit(event)} noValidate>
        {mode.kind !== 'password' ? <Field label="Nome" error={errors.name}>{(props) => <input {...props} value={name} onChange={(event) => setName(event.target.value)} />}</Field> : null}
        {mode.kind === 'create' ? <Field label="E-mail" error={errors.email}>{(props) => <input {...props} type="email" autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} />}</Field> : null}
        {mode.kind !== 'edit' ? <Field label={mode.kind === 'create' ? 'Senha temporária' : 'Nova senha'} error={errors.password} hint="Passe a senha ao usuário com cuidado; ele deve trocá-la no primeiro acesso.">{(props) => <input {...props} type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />}</Field> : null}
        {mode.kind !== 'password' ? (
          <Field label="Perfil" hint="Dono: tudo. Gerente: tudo menos usuários. Recepção: conversas, reservas e pedidos.">
            {(props) => (
              <select {...props} value={role} onChange={(event) => setRole(event.target.value as Role)}>
                {Object.entries(ROLE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            )}
          </Field>
        ) : null}
        {apiError ? <p className="form-error" role="alert">{apiError}</p> : null}
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={isSaving}>{isSaving ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
    </Modal>
  );
}
