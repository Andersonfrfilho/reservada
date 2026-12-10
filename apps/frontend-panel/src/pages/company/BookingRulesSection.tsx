// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { fetchBookingRules, saveBookingRules, type BookingRules } from '@/api/bookingRulesApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { Field, Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { Stepper } from '@/ui/Stepper';
import { useToast } from '@/ui/Toast';

import { CancellationBandsEditor } from './CancellationBandsEditor';
import { fieldErrorsOf, formatCentsAsReais, hoursToMinutes, MAXIMUM_HOLD_HOURS, minutesToHours, parseReaisToCents, pluralize, type FieldErrors } from './bookingRulesDraft';

const GUEST_RULES_MAXIMUM = 2000;
const HOLD_CHANNELS = [
  { key: 'whatsapp', label: 'Prazo da reserva no WhatsApp', hint: 'Quanto tempo o hóspede tem para pagar quando pede pelo robô.' },
  { key: 'site', label: 'Prazo da reserva no site', hint: 'O mesmo, para pedidos feitos pelo site.' },
  { key: 'panel', label: 'Prazo da reserva no painel', hint: 'O mesmo, para reservas criadas pela equipe.' },
] as const;

function hoursUnit(value: number): string {
  return pluralize(value, 'hora', 'horas');
}

function daysUnit(value: number): string {
  return pluralize(value, 'dia', 'dias');
}

export function BookingRulesSection(): ReactNode {
  const toast = useToast();
  const resource = useResource(fetchBookingRules, []);
  const [draft, setDraft] = useState<BookingRules | undefined>(undefined);
  const [depositAmountText, setDepositAmountText] = useState<string | undefined>(undefined);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const rules = draft ?? resource.data;

  if (resource.error && !rules) return <ErrorState message={resource.error} onRetry={resource.reload} />;
  if (!rules) return <LoadingState label="Carregando…" />;
  const amountText = depositAmountText ?? formatCentsAsReais(rules.securityDeposit.defaultAmountCents);
  const amountCents = parseReaisToCents(amountText);
  const isFullPlan = rules.paymentPlan === 'full';

  function change(changes: Partial<BookingRules>): void {
    setDraft({ ...rules!, ...changes });
  }

  async function handleSave(): Promise<void> {
    if (amountCents === undefined) { setErrors({ 'securityDeposit.defaultAmountCents': 'Informe um valor em reais, como 500,00.' }); return; }
    setIsSaving(true);
    setErrors({});
    try {
      const saved = await saveBookingRules({ ...rules!, securityDeposit: { ...rules!.securityDeposit, defaultAmountCents: amountCents } });
      resource.setData(saved);
      setDraft(undefined);
      setDepositAmountText(undefined);
      toast.success('Regras de reserva e pagamento salvas.');
    } catch (caught) {
      const fieldErrors = fieldErrorsOf(caught);
      if (fieldErrors) setErrors(fieldErrors);
      toast.error(fieldErrors ? 'Confira os campos marcados.' : errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section id="pagamento" className="card company-card" aria-labelledby="booking-rules-title">
      <h2 id="booking-rules-title">Regras de reserva e pagamento</h2>
      <p className="hint">Valem para a reserva aguardando pagamento: o hóspede reserva a data e paga dentro do prazo para confirmar. Ligue só depois de conectar a conta de pagamento da empresa.</p>
      <Toggle label="Cobrar online para confirmar a reserva" isChecked={rules.isPrepaidBookingEnabled} onChange={(isPrepaidBookingEnabled) => change({ isPrepaidBookingEnabled })} />
      <Toggle label="Cobrar o valor total na reserva (sem sinal e sem saldo a cobrar depois)" isChecked={isFullPlan} onChange={(isFull) => change({ paymentPlan: isFull ? 'full' : 'deposit' })} />
      <Toggle label="Cobrar Pix, boleto e cartão pelo Asaas (o cartão pode ser parcelado; Apple Pay e Google Pay seguem pela Stripe). Só vale com o Asaas conectado, testado e com o token do webhook; senão a Stripe segue cobrando" isChecked={rules.paymentGateway === 'asaas'} onChange={(isAsaas) => change({ paymentGateway: isAsaas ? 'asaas' : 'stripe' })} />
      {isFullPlan ? <Toggle label="Mostrar no resumo do site a linha do pagamento e o prazo para pagar" isChecked={rules.isPaymentDetailInSummary} onChange={(isPaymentDetailInSummary) => change({ isPaymentDetailInSummary })} /> : null}
      <p className="hint">Com a entrada em até 2 dias, o prazo é de no máximo 2 horas em qualquer canal. Nos outros casos, o prazo nunca passa das 12h da véspera da entrada, nem no boleto.</p>
      <div className="form-grid">
        {HOLD_CHANNELS.map((channel) => (
          <div key={channel.key}>
            <Stepper label={channel.label} hint={channel.hint} value={minutesToHours(rules.holdMinutesByChannel[channel.key])} minimum={1} maximum={MAXIMUM_HOLD_HOURS} unit={hoursUnit}
              onChange={(hours) => change({ holdMinutesByChannel: { ...rules.holdMinutesByChannel, [channel.key]: hoursToMinutes(hours) } })} />
            {errors[`holdMinutesByChannel.${channel.key}`] ? <small role="alert" className="field-error">{errors[`holdMinutesByChannel.${channel.key}`]}</small> : null}
          </div>
        ))}
        <Stepper label="Reservas ativas por contato" hint="Quantas reservas aguardando pagamento o mesmo contato mantém ao mesmo tempo. Ao passar disso, a mais antiga é invalidada e as datas voltam a ficar livres; ninguém é barrado." value={rules.maxActiveHoldsPerContact} minimum={1} maximum={20}
          unit={(value) => pluralize(value, 'reserva', 'reservas')} onChange={(maxActiveHoldsPerContact) => change({ maxActiveHoldsPerContact })} />
        <Stepper label="Reservas do site por conexão" hint="Quantas reservas sem pagamento a mesma conexão de internet pode manter pelo site. Impede que alguém bloqueie a agenda usando vários telefones." value={rules.maxActiveHoldsPerIp} minimum={1} maximum={50}
          unit={(value) => pluralize(value, 'reserva', 'reservas')} onChange={(maxActiveHoldsPerIp) => change({ maxActiveHoldsPerIp })} />
        {isFullPlan ? null : <>
        <Stepper label="Sinal" hint="Parte do total paga para segurar a data. O pacote poderá ter um valor próprio." value={rules.depositPercent} minimum={1} maximum={100}
          unit={() => '% do total'} onChange={(depositPercent) => change({ depositPercent })} />
        <Stepper label="Vencimento do saldo" hint="Quantos dias úteis antes da entrada o saldo vence (fim de semana e feriado não contam)." value={rules.balanceDueDaysBeforeCheckIn} minimum={0} maximum={90}
          unit={(value) => (value === 1 ? '1 dia útil antes' : `${value} dias úteis antes`)} onChange={(balanceDueDaysBeforeCheckIn) => change({ balanceDueDaysBeforeCheckIn })} />
        <Stepper label="Lembrete do saldo" hint="Quantos dias antes do vencimento o hóspede é lembrado." value={rules.balanceReminderDaysBeforeDue} minimum={0} maximum={30}
          unit={(value) => `${daysUnit(value)} antes`} onChange={(balanceReminderDaysBeforeDue) => change({ balanceReminderDaysBeforeDue })} />
        </>}
        <Stepper label="Cartão: antecedência mínima" hint="Com a entrada mais perto do que isso, só Pix (cartão pago em cima da hora é o mais contestado). 0 = cartão sempre." value={rules.cardMinDaysBeforeCheckIn} minimum={0} maximum={365}
          unit={(value) => `${daysUnit(value)} antes`} onChange={(cardMinDaysBeforeCheckIn) => change({ cardMinDaysBeforeCheckIn })} />
        <Stepper label="Cartão: parcelas sem juros" hint="Quantas vezes o hóspede pode parcelar o cartão, sem juros para ele (a taxa do parcelamento fica com a empresa). Só vale com o Asaas. 1 = só à vista." value={rules.cardMaxInstallments} minimum={1} maximum={12}
          unit={(value) => (value === 1 ? 'só à vista' : `até ${value}x`)} onChange={(cardMaxInstallments) => change({ cardMaxInstallments })} />
        <Stepper label="Cartão: parcela mínima" hint="Menor valor de cada parcela. Uma reserva de valor baixo mostra menos opções de parcelas." value={Math.round(rules.cardMinInstallmentCents / 100)} minimum={1} maximum={5000}
          unit={(value) => `R$ ${value},00`} onChange={(reais) => change({ cardMinInstallmentCents: reais * 100 })} />
        <Stepper label="Pix: desconto" hint="Quanto o hóspede economiza ao pagar no Pix (a taxa do Pix é bem menor que a do cartão). O desconto aparece na escolha da forma de pagamento, na tela de pagamento e no detalhe da reserva. 0 = sem desconto." value={rules.pixDiscountPercent} minimum={0} maximum={20}
          unit={(value) => (value === 0 ? 'sem desconto' : `${value}% de desconto`)} onChange={(pixDiscountPercent) => change({ pixDiscountPercent })} />
        <Stepper label="Boleto: dias úteis extras" hint="Prazo da reserva no boleto: vencimento mais estes dias úteis." value={rules.boletoExtraBusinessDays} minimum={0} maximum={10}
          unit={(value) => pluralize(value, 'dia útil', 'dias úteis')} onChange={(boletoExtraBusinessDays) => change({ boletoExtraBusinessDays })} />
        <Stepper label="Boleto: antecedência mínima" hint="O boleto só é oferecido com a entrada a esta distância ou mais." value={rules.boletoMinDaysBeforeCheckIn} minimum={0} maximum={365}
          unit={(value) => `${daysUnit(value)} antes`} onChange={(boletoMinDaysBeforeCheckIn) => change({ boletoMinDaysBeforeCheckIn })} />
      </div>
      <fieldset className="bands-editor">
        <legend>Caução</legend>
        <Toggle label="Cobrar caução de quem reserva dentro do prazo de cancelamento" isChecked={rules.securityDeposit.mode === 'required'}
          onChange={(isOn) => change({ securityDeposit: { ...rules.securityDeposit, mode: isOn ? 'required' : 'none' } })} />
        {rules.securityDeposit.mode === 'none' ? null : (
          <>
            <p className="hint">Quem reserva com a entrada a menos dias do que o prazo aceita um termo e paga a caução à parte, por qualquer forma de pagamento. O aceite fica registrado com data, hora e IP, e a caução volta pelo estorno depois da saída.</p>
            <div className="form-grid">
              <Field label="Valor da caução (R$)" hint="Cobrado à parte da estadia." error={errors['securityDeposit.defaultAmountCents']}>
                {(props) => <input {...props} inputMode="decimal" autoComplete="off" value={amountText} onChange={(event) => setDepositAmountText(event.target.value)} />}
              </Field>
              <div>
                <Stepper label="Prazo de cancelamento" hint="Reserva feita com a entrada a menos dias do que isto paga a caução." value={rules.securityDeposit.cancellationDeadlineDays} minimum={0} maximum={365}
                  unit={(value) => `${daysUnit(value)} antes da entrada`} onChange={(cancellationDeadlineDays) => change({ securityDeposit: { ...rules.securityDeposit, cancellationDeadlineDays } })} />
                {errors['securityDeposit.cancellationDeadlineDays'] ? <small role="alert" className="field-error">{errors['securityDeposit.cancellationDeadlineDays']}</small> : null}
              </div>
            </div>
            <Field label="Regras da caução para o hóspede (opcional)" hint="Entram no fim do termo: o que a caução cobre, regras da casa." error={errors['securityDeposit.guestRules']}>
              {(props) => <textarea {...props} rows={4} maxLength={GUEST_RULES_MAXIMUM} value={rules.securityDeposit.guestRules}
                onChange={(event) => change({ securityDeposit: { ...rules.securityDeposit, guestRules: event.target.value } })} />}
            </Field>
          </>
        )}
      </fieldset>
      <Stepper label="Cancelar reserva paga: prazo" hint="Último dia em que o hóspede pode pedir o cancelamento de uma reserva paga pela Minha conta. 0 = até o dia da entrada." value={rules.guestCancelMinDaysBeforeCheckIn} minimum={0} maximum={365}
        unit={(value) => `${daysUnit(value)} antes`} onChange={(guestCancelMinDaysBeforeCheckIn) => change({ guestCancelMinDaysBeforeCheckIn })} />
      <Stepper label="Cancelamentos pagos por ano" hint="Quem chega a este número de cancelamentos pagos aprovados no ano não reserva mais pelo site e pelo WhatsApp, até a equipe liberar. 0 = sem limite." value={rules.guestCancelLimitPerYear} minimum={0} maximum={20}
        unit={(value) => (value === 1 ? '1 cancelamento' : `${value} cancelamentos`)} onChange={(guestCancelLimitPerYear) => change({ guestCancelLimitPerYear })} />
      <CancellationBandsEditor bands={rules.cancellationBands} errors={errors} onChange={(cancellationBands) => change({ cancellationBands })} />
      <div className="company-actions">
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving || (!draft && depositAmountText === undefined)} onClick={() => void handleSave()}><Icon name="check" />{isSaving ? 'Salvando…' : 'Salvar regras'}</button>
      </div>
    </section>
  );
}
