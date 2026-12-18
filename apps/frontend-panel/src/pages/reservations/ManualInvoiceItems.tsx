// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { formatCents } from '@/lib/format';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { Stepper } from '@/ui/Stepper';
import { lineCents, maskUnitInput, MANUAL_DESCRIPTION_MAXIMUM, MANUAL_QUANTITY_MAXIMUM, type DraftItem, type ItemErrors } from './manualInvoiceDraft';

type ManualInvoiceItemProps = {
  readonly item: DraftItem;
  readonly position: number;
  readonly errors: ItemErrors;
  readonly canRemove: boolean;
  readonly onChange: (item: DraftItem) => void;
  readonly onTouch: (key: string) => void;
  readonly onRemove: () => void;
};

export function ManualInvoiceItem({ item, position, errors, canRemove, onChange, onTouch, onRemove }: ManualInvoiceItemProps): ReactNode {
  return (
    <li className="manual-invoice-item">
      <Field label={`Item ${position} · descrição`} error={errors.description}>
        {(props) => <input {...props} type="text" maxLength={MANUAL_DESCRIPTION_MAXIMUM} onBlur={() => onTouch(item.key)} value={item.description} onChange={(event) => onChange({ ...item, description: event.target.value })} />}
      </Field>
      <Stepper label="Quantidade" value={item.quantity} minimum={1} maximum={MANUAL_QUANTITY_MAXIMUM} unit={() => ''} onChange={(quantity) => onChange({ ...item, quantity })} />
      <Field label="Valor unitário" error={errors.unit}>
        {(props) => <input {...props} type="text" inputMode="numeric" placeholder="R$ 0,00" onBlur={() => onTouch(item.key)} value={item.unitMasked} onChange={(event) => onChange({ ...item, unitMasked: maskUnitInput(event.target.value) })} />}
      </Field>
      <p className="manual-invoice-subtotal"><span className="muted">Subtotal</span><strong>{formatCents(lineCents(item))}</strong></p>
      <button type="button" className="btn btn-secondary" disabled={!canRemove} aria-label={`Remover item ${position}`} onClick={onRemove}><Icon name="close" />Remover</button>
    </li>
  );
}
