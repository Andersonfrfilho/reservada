// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { Field } from '@/ui/Field';
import { FilePicker } from '@/ui/FilePicker';
import { Icon } from '@/ui/Icon';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';

import { evolutionLineProfileApi, type EvolutionLine } from './evolutionLinesApi';

type EvolutionProfileDialogProps = { readonly line: EvolutionLine; readonly onClose: () => void };

// The post-sale line is an ordinary WhatsApp account: its name and photo change at once on the phone, no review.
export function EvolutionProfileDialog({ line, onClose }: EvolutionProfileDialogProps): ReactNode {
  const toast = useToast();
  const [name, setName] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  async function run(work: () => Promise<unknown>, success: string): Promise<void> {
    setIsBusy(true);
    try {
      await work();
      toast.success(success);
    } catch (error: unknown) {
      toast.error(errorMessage(error));
    } finally {
      setIsBusy(false);
    }
  }

  function handleName(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void run(() => evolutionLineProfileApi.rename(line.id, name), 'Nome da linha trocado.');
  }

  return (
    <Modal title={`Nome e foto · ${line.label}`} onClose={onClose}>
      <div className="evolution-profile">
        <form className="evolution-new" onSubmit={handleName}>
          <Field label="Nome no WhatsApp" hint="Até 25 caracteres. Muda na hora.">
            {(props) => <input {...props} value={name} maxLength={25} onChange={(event) => setName(event.target.value)} />}
          </Field>
          <button type="submit" className="btn btn-primary" disabled={isBusy || name.trim().length < 2}><Icon name="check" />Salvar nome</button>
        </form>
        <div className="evolution-profile-photo">
          <FilePicker label="Trocar foto" ariaLabel="Escolher foto da linha (JPG ou PNG)" accept="image/jpeg,image/png" isDisabled={isBusy}
            onPick={(file) => void run(() => evolutionLineProfileApi.photo(line.id, file), 'Foto da linha trocada.')} />
          <small className="muted">JPG ou PNG, quadrada, até 5 MB.</small>
        </div>
      </div>
    </Modal>
  );
}
