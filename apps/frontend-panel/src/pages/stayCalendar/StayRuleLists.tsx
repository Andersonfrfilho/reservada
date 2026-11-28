// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { STAY_RULE_KIND, type BlockedDate, type BookingSeason, type StaffDayOff, type StayCalendar, type StayRuleKind } from '@/api/stayRulesApi';
import { Chip } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';

import { describeDateRange, describeStayShape } from '../../../../api/src/shared/booking/stayRules';
import { describeWeekdays } from '../../../../api/src/shared/booking/packageBookingRules';

const BLOCKS_TEXT = { both: 'sem entradas e saídas', arrival: 'sem entradas', departure: 'sem saídas' } as const;

export type EditTarget =
  | { readonly kind: typeof STAY_RULE_KIND.SEASON; readonly item: BookingSeason | undefined }
  | { readonly kind: typeof STAY_RULE_KIND.DAY_OFF; readonly item: StaffDayOff | undefined }
  | { readonly kind: typeof STAY_RULE_KIND.BLOCKED_DATE; readonly item: BlockedDate | undefined };

type StayRuleListsProps = {
  readonly calendar: StayCalendar;
  readonly packageNames: ReadonlyMap<string, string>;
  readonly onEdit: (target: EditTarget) => void;
  readonly onRemove: (params: { readonly kind: StayRuleKind; readonly ruleId: string; readonly name: string }) => void;
};

function packagesText(params: { readonly ids: readonly string[]; readonly names: ReadonlyMap<string, string>; readonly whenEmpty: string }): string {
  if (params.ids.length === 0) return params.whenEmpty;
  return params.ids.map((id) => params.names.get(id) ?? 'pacote removido').join(', ');
}

function RuleRow(props: { readonly title: string; readonly lines: readonly string[]; readonly chips: ReactNode; readonly onEdit: () => void; readonly onRemove: () => void }): ReactNode {
  return (
    <li>
      <div className="rule-main">
        <strong>{props.title}</strong>
        {props.lines.map((line) => <span key={line}>{line}</span>)}
        <div className="rule-chips">{props.chips}</div>
      </div>
      <div className="rule-actions">
        <button type="button" className="btn btn-secondary btn-small" onClick={props.onEdit}><Icon name="edit" />Editar</button>
        <button type="button" className="btn btn-secondary btn-small" aria-label={`Apagar ${props.title}`} onClick={props.onRemove}><Icon name="trash" /></button>
      </div>
    </li>
  );
}

function RuleSection(props: { readonly title: string; readonly hint: string; readonly empty: string; readonly addLabel: string; readonly onAdd: () => void; readonly children: ReactNode; readonly count: number }): ReactNode {
  return (
    <section className="card stay-rules-section">
      <header className="stay-rules-head">
        <div><h2>{props.title}</h2><p className="hint">{props.hint}</p></div>
        <button type="button" className="btn btn-primary" onClick={props.onAdd}><Icon name="plus" />{props.addLabel}</button>
      </header>
      {props.count === 0 ? <p className="muted">{props.empty}</p> : <ul className="rule-list">{props.children}</ul>}
    </section>
  );
}

// The three kinds of rule, each with its own add button and the rule written in plain words.
export function StayRuleLists({ calendar, packageNames, onEdit, onRemove }: StayRuleListsProps): ReactNode {
  return (
    <>
      <RuleSection title="Temporadas" hint="Durante a temporada, a entrada e a saída seguem a regra dela. Fora dela, volta a regra do pacote."
        empty="Nenhuma temporada. Fora delas vale a regra de cada pacote." addLabel="Nova temporada" count={calendar.seasons.length} onAdd={() => onEdit({ kind: STAY_RULE_KIND.SEASON, item: undefined })}>
        {calendar.seasons.map((season) => (
          <RuleRow key={season.id} title={season.name} onEdit={() => onEdit({ kind: STAY_RULE_KIND.SEASON, item: season })} onRemove={() => onRemove({ kind: STAY_RULE_KIND.SEASON, ruleId: season.id, name: season.name })}
            lines={[describeDateRange(season), describeStayShape(season), packagesText({ ids: season.packageIds, names: packageNames, whenEmpty: 'Todos os pacotes de hospedagem' })]}
            chips={<>{season.isActive ? <Chip tone="green">Ativa</Chip> : <Chip tone="gray">Desligada</Chip>}{season.notice ? <Chip tone="teal">Com aviso</Chip> : <Chip tone="outline">Sem aviso</Chip>}</>} />
        ))}
      </RuleSection>
      <RuleSection title="Folgas da equipe" hint="Dias da semana em que ninguém chega ou sai, em todos os pacotes."
        empty="Nenhuma folga cadastrada." addLabel="Nova folga" count={calendar.daysOff.length} onAdd={() => onEdit({ kind: STAY_RULE_KIND.DAY_OFF, item: undefined })}>
        {calendar.daysOff.map((dayOff) => (
          <RuleRow key={dayOff.id} title={dayOff.label} onEdit={() => onEdit({ kind: STAY_RULE_KIND.DAY_OFF, item: dayOff })} onRemove={() => onRemove({ kind: STAY_RULE_KIND.DAY_OFF, ruleId: dayOff.id, name: dayOff.label })}
            lines={[`${describeWeekdays(dayOff.weekdays)}: ${BLOCKS_TEXT[dayOff.blocks]}`]} chips={<Chip tone="amber">Folga</Chip>} />
        ))}
      </RuleSection>
      <RuleSection title="Datas bloqueadas" hint="Valem mais que a temporada: fechado, ou com uma regra só para essas datas."
        empty="Nenhuma data bloqueada." addLabel="Nova data" count={calendar.blockedDates.length} onAdd={() => onEdit({ kind: STAY_RULE_KIND.BLOCKED_DATE, item: undefined })}>
        {calendar.blockedDates.map((blocked) => (
          <RuleRow key={blocked.id} title={blocked.label} onEdit={() => onEdit({ kind: STAY_RULE_KIND.BLOCKED_DATE, item: blocked })} onRemove={() => onRemove({ kind: STAY_RULE_KIND.BLOCKED_DATE, ruleId: blocked.id, name: blocked.label })}
            lines={[describeDateRange(blocked), blocked.rule ? describeStayShape(blocked.rule) : 'Ninguém chega, fica ou sai', packagesText({ ids: blocked.packageIds, names: packageNames, whenEmpty: 'Todos os pacotes' })]}
            chips={blocked.mode === 'closed' ? <Chip tone="red">Fechado</Chip> : <Chip tone="peach">Regra especial</Chip>} />
        ))}
      </RuleSection>
    </>
  );
}
