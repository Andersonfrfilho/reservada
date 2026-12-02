// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { createAddon, updateAddon, type AddonGroup, type AddonRules, type AddonView } from '@/api/addonsApi';
import { errorMessage } from '@/api/http';
import { listPackages } from '@/api/catalogApi';
import { useResource } from '@/hooks/useResource';
import { ADDON_CATEGORIES, MAXIMUM_ADDON_ITEMS, MAXIMUM_ADDON_NOTICE_DAYS, type AddonCategory } from '@/lib/addons';
import { OCCASION_KINDS, OCCASION_LABEL, type OccasionKind } from '@/lib/welcome';
import { Field, Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { Modal } from '@/ui/Modal';
import { MoneyInput } from '@/pages/catalog/packageRules/MoneyInput';
import { MultiSelectMenu } from '@/ui/MultiSelectMenu';
import { SelectMenu } from '@/ui/SelectMenu';
import { useToast } from '@/ui/Toast';

const CATEGORY_OPTIONS = ADDON_CATEGORIES.map((category) => ({ id: category, label: category === 'lodging' ? 'Hospedagem' : 'Eventos' }));
const OCCASION_OPTIONS = OCCASION_KINDS.map((kind) => ({ id: kind, label: OCCASION_LABEL[kind] }));

type AddonDialogProps = { addon: AddonView | undefined; groups: readonly AddonGroup[]; onClose: () => void; onSaved: () => void };

// Creates or edits an optional extra: name, group, price (or "sob consulta"), description and where/when it is offered. The photo stays in "Cardápio e pacotes".
export function AddonDialog({ addon, groups, onClose, onSaved }: AddonDialogProps): ReactNode {
  const toast = useToast();
  const packages = useResource(listPackages, []);
  const [rules, setRules] = useState<AddonRules>(addon?.rules ?? { occasionKinds: [], categories: ['lodging'], packageIds: [], minimumNoticeDays: null, items: [] });
  const [name, setName] = useState(addon?.name ?? '');
  const [groupName, setGroupName] = useState(addon?.groupName ?? groups[0]?.name ?? '');
  const [description, setDescription] = useState(addon?.description ?? '');
  const [isPriceOnRequest, setIsPriceOnRequest] = useState(addon === undefined || addon.priceCents === null);
  const [priceCents, setPriceCents] = useState(addon?.priceCents ?? 0);
  const [priceNote, setPriceNote] = useState(addon?.priceNote ?? '');
  const [isPaused, setIsPaused] = useState(addon?.isPaused ?? false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const packageOptions = (packages.data ?? []).filter((item) => rules.categories.includes(item.category)).map((item) => ({ id: item.id, label: item.name }));

  async function handleSave(): Promise<void> {
    if (name.trim() === '' || groupName === '') {
      setError(groupName === '' ? 'Crie um grupo antes de criar o opcional.' : 'Informe o nome do opcional.');
      return;
    }
    setError(undefined);
    setIsSaving(true);
    try {
      const input = {
        groupName, name: name.trim(), description: description.trim(), priceCents: isPriceOnRequest ? null : priceCents, priceNote: priceNote.trim(), position: addon?.position ?? 0, isPaused,
        rules: { ...rules, items: rules.items.map((item) => item.trim()).filter((item) => item !== '') },
      };
      if (addon) await updateAddon(addon.id, input);
      else await createAddon(input);
      toast.success(addon ? 'Opcional salvo.' : 'Opcional criado.');
      onSaved();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal title={addon ? `Opcional: ${addon.name}` : 'Novo opcional'} onClose={onClose} isWide>
      <div className="form-grid">
        <Field label="Nome" error={error !== undefined && name.trim() === '' ? error : undefined}>{(props) => <input {...props} maxLength={160} value={name} onChange={(event) => setName(event.target.value)} />}</Field>
        <Field label="Grupo" error={groupName === '' ? error : undefined}>
          {(props) => <SelectMenu id={props.id} label="Grupo" value={groupName} options={groups.map((group) => ({ id: group.name, label: group.name }))} onChange={setGroupName} />}
        </Field>
        <div className="is-wide"><Field label="Descrição" hint="Curta. Aceita **negrito** e _itálico_.">{(props) => <textarea {...props} rows={3} maxLength={800} value={description} onChange={(event) => setDescription(event.target.value)} />}</Field></div>
        <div className="is-wide"><Toggle label="Valor sob consulta (sem preço fixo)" isChecked={isPriceOnRequest} onChange={setIsPriceOnRequest} /></div>
        {isPriceOnRequest
          ? <Field label="Texto do valor" hint="Aparece no lugar do preço.">{(props) => <input {...props} maxLength={120} value={priceNote} placeholder="Valor sob consulta" onChange={(event) => setPriceNote(event.target.value)} />}</Field>
          : <Field label="Valor">{(props) => <MoneyInput id={props.id} cents={priceCents} describedBy={props['aria-describedby']} onChange={setPriceCents} />}</Field>}
        <div className="is-wide"><Toggle label="Pausado (não aparece para o hóspede)" isChecked={isPaused} onChange={setIsPaused} /></div>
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
          <div className="addon-row" key={index}>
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
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving || rules.categories.length === 0} onClick={() => void handleSave()}>{isSaving ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </Modal>
  );
}
