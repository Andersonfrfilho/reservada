// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { listPackages } from '@/api/catalogApi';
import { errorMessage } from '@/api/http';
import { testStayDate, type StayTestResult } from '@/api/stayRulesApi';
import { useResource } from '@/hooks/useResource';
import { Chip } from '@/ui/Chip';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { SelectMenu } from '@/ui/SelectMenu';
import { SingleDatePicker } from '@/ui/dateRange/SingleDatePicker';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

function formatDate(isoDate: string): string {
  return `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}/${isoDate.slice(0, 4)}`;
}

function siteAnswer(result: StayTestResult): string {
  if (!result.isArrivalAllowed) return `O dia aparece riscado. Entrada possível: ${result.startDays}.`;
  if (result.refusal) return `O dia abre, mas a estadia não fecha: ${result.refusal}.`;
  const end = result.checkOut ? `, saída em ${formatDate(result.checkOut)}${result.nights ? ` (${result.nights} diárias)` : ''}` : ', o hóspede escolhe a saída';
  return `Entrada em ${formatDate(result.date)}${end}.`;
}

// "Testar uma data": what the site and the bot will offer for a package and an arrival day, from the same rules the API applies.
export function TestDatePanel(): ReactNode {
  const packages = useResource(listPackages, []);
  const [packageId, setPackageId] = useState('');
  const [date, setDate] = useState('');
  const [result, setResult] = useState<StayTestResult | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const options = [{ id: '', label: 'Escolher…' }, ...(packages.data ?? []).map((item) => ({ id: item.id, label: item.name, group: item.category === 'lodging' ? 'Hospedagem' : 'Eventos' }))];

  async function handleTest(): Promise<void> {
    if (packageId === '' || date === '') return setError('Escolha o pacote e a data.');
    setError(undefined);
    try {
      setResult(await testStayDate({ packageId, date }));
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <section className="card stay-test" aria-labelledby="stay-test-title">
      <h2 id="stay-test-title">Testar uma data</h2>
      <p className="hint">Veja o que o site e o robô oferecem para uma entrada nesse dia.</p>
      <div className="form-grid stay-test-fields">
        <Field label="Pacote">{(props) => <SelectMenu id={props.id} label="Pacote" value={packageId} options={options} onChange={setPackageId} />}</Field>
        <Field label="Dia da entrada" error={error}>{(props) => <SingleDatePicker id={props.id} isInvalid={props['aria-invalid']} describedBy={props['aria-describedby']} value={date} onChange={setDate} isPastAllowed />}</Field>
        <div className="stay-test-action"><button type="button" className="btn btn-primary" onClick={() => void handleTest()}><Icon name="calendar" />Testar</button></div>
      </div>
      {result ? (
        <div className="stay-test-result" role="status">
          <div className="rule-chips">
            {result.isArrivalAllowed && !result.refusal ? <Chip tone="green"><Icon name="check" />Aceita</Chip> : <Chip tone="red"><Icon name="alert" />Recusada</Chip>}
            {result.seasonName ? <Chip tone="amber"><Icon name="sun" />{result.seasonName}</Chip> : <Chip tone="outline">Regra do pacote</Chip>}
            {result.specialLabel ? <Chip tone="peach">{result.specialLabel}</Chip> : null}
            {result.holiday ? <Chip tone="teal">Feriado: {result.holiday}</Chip> : null}
          </div>
          <dl className="stay-test-answers">
            <dt>No site</dt><dd>{siteAnswer(result)}{result.estimatedPriceCents === null ? '' : ` Estimativa: ${brl.format(result.estimatedPriceCents / 100)}.`}</dd>
            <dt>No robô</dt><dd className="bot-answer">{result.botAnswer}</dd>
          </dl>
        </div>
      ) : null}
    </section>
  );
}
