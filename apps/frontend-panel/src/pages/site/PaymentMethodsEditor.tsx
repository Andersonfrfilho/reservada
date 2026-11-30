// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { PAYMENT_METHOD_KEYS, type PaymentMethodKey } from '@/api/types';
import { Field } from '@/ui/Field';
import { MultiSelectMenu } from '@/ui/MultiSelectMenu';

const PAYMENT_METHOD_LABELS: Readonly<Record<PaymentMethodKey, string>> = {
  pix: 'Pix', debit: 'Cartão de débito', credit: 'Cartão de crédito', cash: 'Dinheiro', 'bank-transfer': 'Transferência bancária', boleto: 'Boleto',
};

const OPTIONS = PAYMENT_METHOD_KEYS.map((key) => ({ id: key, label: PAYMENT_METHOD_LABELS[key] }));

type PaymentMethodsEditorProps = { readonly value: readonly PaymentMethodKey[] | undefined; readonly onChange: (next: PaymentMethodKey[]) => void };

export function PaymentMethodsEditor({ value, onChange }: PaymentMethodsEditorProps): ReactNode {
  return (
    <section className="card" data-preview-field="paymentMethods">
      <h2>Formas de pagamento</h2>
      <p className="muted">Aparecem no rodapé do site, com o nome em cada idioma. Nenhuma escolhida: o bloco não aparece.</p>
      <div className="form-grid">
        <Field label="Formas aceitas">
          {(props) => <MultiSelectMenu id={props.id} label="Formas aceitas" emptyLabel="Nenhuma" options={OPTIONS} values={value ?? []} onChange={(keys) => onChange(PAYMENT_METHOD_KEYS.filter((key) => keys.includes(key)))} />}
        </Field>
      </div>
    </section>
  );
}
