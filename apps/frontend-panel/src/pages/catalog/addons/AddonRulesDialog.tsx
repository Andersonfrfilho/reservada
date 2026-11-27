// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { saveAddonRules, type AddonRules, type AddonView } from '@/api/addonsApi';
import { errorMessage } from '@/api/http';
import { listPackages } from '@/api/catalogApi';
import { useResource } from '@/hooks/useResource';
import { ADDON_CATEGORIES, MAXIMUM_ADDON_ITEMS, MAXIMUM_ADDON_NOTICE_DAYS, type AddonCategory } from '@/lib/addons';
import { OCCASION_KINDS, OCCASION_LABEL, type OccasionKind } from '@/lib/welcome';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { Modal } from '@/ui/Modal';
import { MultiSelectMenu } from '@/ui/MultiSelectMenu';
import { useToast } from '@/ui/Toast';

const CATEGORY_OPTIONS = ADDON_CATEGORIES.map((category) => ({ id: category, label: category === 'lodging' ? 'Hospedagem' : 'Eventos' }));
const OCCASION_OPTIONS = OCCASION_KINDS.map((kind) => ({ id: kind, label: OCCASION_LABEL[kind] }));

type AddonRulesDialogProps = { addon: AddonView; onClose: () => void; onSaved: () => void };

// Where and when an optional extra is offered; its name, price, photo, description and group are edited in "Cardápio e pacotes".
export function AddonRulesDialog({ addon, onClose, onSaved }: AddonRulesDialogProps): ReactNode {
  const toast = useToast();
  const packages = useResource(listPackages, []);
  const [rules, setRules] = useState<AddonRules>(addon.rules);
  const [isSaving, setIsSaving] = useState(false);
  const packageOptions = (packages.data ?? []).filter((item) => rules.categories.includes(item.category)).map((item) => ({ id: item.id, label: item.name }));

  async function handleSave(): Promise<void> {
    setIsSaving(true);
    try {
      await saveAddonRules(addon.id, { ...rules, items: rules.items.map((item) => item.trim()).filter((item) => item !== '') });
      toast.success('Regras do opcional salvas.');
      onSaved();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal title={`Regras: ${addon.name}`} onClose={onClose} isWide>
      <div className="form-grid">
        <Field label="Aparece em" hint="Pelo menos um.">
          {(props) => <MultiSelectMenu id={props.id} label="Aparece em" options={CATEGORY_OPTIONS} values={rules.categories} onChange={(values) => setRules({ ...rules, categories: values as AddonCategory[] })} />}
        </Field>
        <Field label="Só para estes pacotes" hint="Vazio = todos de hospedagem/eventos escolhidos.">
          {(props) => <MultiSelectMenu id={props.id} label="Pacotes" options={packageOptions} values={rules.packageIds} onChange={(values) => setRules({ ...rules, packageIds: values })} />}
        </Field>
        <Field label="Só nestas ocasiões" hint="Vazio = oferecido em qualquer reserva. Com ocasião, o robô também oferece.">
          {(props) => <MultiSelectMenu id={props.id} label="Ocasiões" options={OCCASION_OPTIONS} values={rules.occasionKinds} onChange={(values) => setRules({ ...rules, occasionKinds: values as OccasionKind[] })} />}
        </Field>
        <Field label="Antecedência mínima (dias)" hint="Vazio = sem aviso. O site avisa quando a entrada está mais perto.">
          {(props) => (
            <input {...props} type="number" min={0} max={MAXIMUM_ADDON_NOTICE_DAYS} value={rules.minimumNoticeDays ?? ''}
              onChange={(event) => setRules({ ...rules, minimumNoticeDays: event.target.value === '' ? null : Number(event.target.value) })} />
          )}
        </Field>
      </div>
      <h3>O que inclui</h3>
      <div className="item-list">
        {rules.items.map((item, index) => (
          <div className="item-row" key={index}>
            <div className="item-wide">
              <Field label={`Item ${index + 1}`}>{(props) => <input {...props} maxLength={120} value={item} onChange={(event) => setRules({ ...rules, items: rules.items.map((entry, position) => (position === index ? event.target.value : entry)) })} />}</Field>
            </div>
            <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Remover item ${index + 1}`} onClick={() => setRules({ ...rules, items: rules.items.filter((_, position) => position !== index) })}><Icon name="trash" /></button>
          </div>
        ))}
      </div>
      {rules.items.length < MAXIMUM_ADDON_ITEMS ? <button type="button" className="btn btn-secondary btn-small" onClick={() => setRules({ ...rules, items: [...rules.items, ''] })}><Icon name="plus" />Adicionar item</button> : null}
      <div className="action-row">
        <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving || rules.categories.length === 0} onClick={() => void handleSave()}>{isSaving ? 'Salvando…' : 'Salvar regras'}</button>
      </div>
    </Modal>
  );
}
