// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { ItemPicker, type ItemPickerItem } from '@adatechnology/conversations-ui';

import type { OfferedPackage } from '@/api/packageOfferApi';
import { formatCents } from '@/lib/format';

type PackagePickerProps = {
  readonly packages: readonly OfferedPackage[];
  readonly selectedIds: readonly string[];
  readonly onChange: (ids: string[]) => void;
};

const PICKER_LABELS = {
  search: 'Buscar pacote', searchPlaceholder: 'Nome do pacote', noMatch: 'Nenhum pacote com esse nome.', selectSuggested: 'Só os que cabem',
} as const;

function priceOf(item: OfferedPackage): string {
  if (item.estimateCents !== undefined) return `${formatCents(item.estimateCents)} nessas datas`;
  return item.fromCents === null ? 'Valor sob consulta' : `A partir de ${formatCents(item.fromCents)}`;
}

// The packages of the conversation in the SDK picker: the ones that fit the dates and the group are tagged and suggested.
export function PackagePicker({ packages, selectedIds, onChange }: PackagePickerProps): ReactNode {
  const items: ItemPickerItem[] = packages.map((item) => ({
    id: item.id, label: item.name, description: priceOf(item),
    badge: item.fits ? { label: 'Cabe nas datas', tone: 'positive' } : { label: 'Não cabe', tone: 'neutral' },
  }));
  return (
    <ItemPicker items={items} selectedIds={selectedIds} onChange={onChange} labels={PICKER_LABELS}
      suggestedIds={packages.filter((item) => item.fits).map((item) => item.id)} />
  );
}
