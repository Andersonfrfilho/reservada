// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import type { OfferedPackage } from '@/api/packageOfferApi';
import { formatCents } from '@/lib/format';
import { Icon } from '@/ui/Icon';
import '@/ui/multiSelectMenu.css';

type PackagePickerProps = {
  readonly packages: readonly OfferedPackage[];
  readonly selectedIds: readonly string[];
  readonly onChange: (ids: string[]) => void;
};

const normalize = (text: string): string => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function priceOf(item: OfferedPackage): string {
  if (item.estimateCents !== undefined) return `${formatCents(item.estimateCents)} nessas datas`;
  return item.fromCents === null ? 'Valor sob consulta' : `A partir de ${formatCents(item.fromCents)}`;
}

// Every package, the ones that fit first and already ticked; search by name, tick or untick with a click or the keyboard.
export function PackagePicker({ packages, selectedIds, onChange }: PackagePickerProps): ReactNode {
  const [query, setQuery] = useState('');
  const visible = packages.filter((item) => normalize(item.name).includes(normalize(query.trim())));
  const fittingIds = packages.filter((item) => item.fits).map((item) => item.id);

  function handleToggle(id: string): void {
    onChange(selectedIds.includes(id) ? selectedIds.filter((selected) => selected !== id) : [...selectedIds, id]);
  }

  return (
    <div className="package-picker multi-select">
      <label className="field">
        <span className="field-label">Buscar pacote</span>
        <input type="search" value={query} placeholder="Nome do pacote" onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div className="package-picker-actions">
        <span>{selectedIds.length === 1 ? '1 escolhido' : `${selectedIds.length} escolhidos`}</span>
        <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange([...new Set([...selectedIds, ...visible.map((item) => item.id)])])}>{query.trim() ? 'Marcar os da busca' : 'Marcar todos'}</button>
        <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange(fittingIds)}>Só os que cabem</button>
        <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange([])}>Limpar</button>
      </div>
      <div className="package-picker-list multi-select-list" role="group" aria-label="Pacotes">
        {visible.length === 0 ? <p className="hint">Nenhum pacote com esse nome.</p> : null}
        {visible.map((item) => (
          <label key={item.id} className="multi-select-option package-picker-option">
            <input type="checkbox" checked={selectedIds.includes(item.id)} onChange={() => handleToggle(item.id)} />
            <span className="multi-select-box" aria-hidden="true"><Icon name="check" /></span>
            <span className="package-picker-name">{item.name}<small>{priceOf(item)}</small></span>
            <span className={item.fits ? 'chip chip-green' : 'chip chip-gray'}>{item.fits ? 'Cabe nas datas' : 'Não cabe'}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
