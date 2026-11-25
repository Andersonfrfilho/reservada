// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { PublicPackage } from '../api/types';
import { formatPrice } from '../lib/format';
import { FormField } from './FormField';

type PackagePickerProps = {
  readonly packages: readonly PublicPackage[];
  readonly value: string;
  readonly onChange: (packageId: string) => void;
};

export function PackagePicker({ packages, value, onChange }: PackagePickerProps): ReactNode {
  const selected = packages.find((item) => item.id === value);
  return (
    <>
      <FormField id="package" label="Pacote">
        {(describedBy) => (
          <select id="package" value={value} aria-describedby={describedBy} onChange={(event) => onChange(event.target.value)}>
            <option value="">Ainda não sei</option>
            {packages.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} — {formatPrice(item.priceCents, item.priceNote)}
              </option>
            ))}
          </select>
        )}
      </FormField>
      {selected !== undefined && (
        <aside className="package-detail" aria-live="polite">
          <p className="package-price">{formatPrice(selected.priceCents, selected.priceNote)}</p>
          {selected.priceCents !== null && selected.priceNote.trim() !== '' && <p className="package-note">{selected.priceNote}</p>}
          {selected.includes.trim() !== '' && (
            <p>
              <strong>Inclui:</strong> {selected.includes}
            </p>
          )}
          {selected.capacity !== null && <p className="package-note">Capacidade: até {selected.capacity} pessoas</p>}
        </aside>
      )}
    </>
  );
}
