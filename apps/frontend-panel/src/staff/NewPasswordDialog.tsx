// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { Field } from '@/ui/Field';
import { Modal } from '@/ui/Modal';

const MINIMUM_PASSWORD_LENGTH = 8;

type NewPasswordDialogProps = { readonly onSubmit: (password: string) => void; readonly onCancel: () => void };

export function NewPasswordDialog({ onSubmit, onCancel }: NewPasswordDialogProps): ReactNode {
  const [password, setPassword] = useState('');
  const error = password.length > 0 && password.length < MINIMUM_PASSWORD_LENGTH
    ? `A senha precisa ter pelo menos ${MINIMUM_PASSWORD_LENGTH} caracteres` : undefined;

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (password.length >= MINIMUM_PASSWORD_LENGTH) onSubmit(password);
  }

  return (
    <Modal title="Redefinir senha" onClose={onCancel}>
      <form onSubmit={handleSubmit}>
        <Field label="Nova senha" hint="A pessoa sai de todos os aparelhos e entra de novo com esta senha." error={error}>
          {(controlProps) => (
            <input {...controlProps} type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
          )}
        </Field>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={password.length < MINIMUM_PASSWORD_LENGTH}>Redefinir senha</button>
        </div>
      </form>
    </Modal>
  );
}
