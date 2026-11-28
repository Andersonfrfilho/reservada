// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { listPackages } from '@/api/catalogApi';
import { useResource } from '@/hooks/useResource';
import { Field } from '@/ui/Field';
import { MultiSelectMenu } from '@/ui/MultiSelectMenu';

type PackagesFieldProps = { readonly values: readonly string[]; readonly emptyMeaning: string; readonly onlyLodging: boolean; readonly onChange: (values: string[]) => void };

export function PackagesField({ values, emptyMeaning, onlyLodging, onChange }: PackagesFieldProps): ReactNode {
  const packages = useResource(listPackages, []);
  const options = (packages.data ?? []).filter((item) => !onlyLodging || item.category === 'lodging').map((item) => ({ id: item.id, label: item.name }));
  return (
    <Field label="Pacotes" hint={`Nenhum escolhido: ${emptyMeaning}.`}>
      {(props) => <MultiSelectMenu id={props.id} label="Pacotes" options={options} values={values} onChange={onChange} />}
    </Field>
  );
}
