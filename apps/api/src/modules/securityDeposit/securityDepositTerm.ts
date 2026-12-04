// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';

import { formatMoney } from '@/shared/text/formatters';

export const SECURITY_DEPOSIT_TERM_VERSION_LENGTH = 16;

export type SecurityDepositTermParams = {
  readonly companyName: string;
  readonly amountCents: number;
  readonly cancellationDeadlineDays: number;
  // What the company wrote for its guests (house rules, what the deposit covers); may be empty.
  readonly guestRules: string;
  // The refund by notice, largest first: the policy has to be shown and accepted before the payment for a card dispute to be answered.
  readonly cancellationBands: readonly { readonly minDaysBeforeCheckIn: number; readonly refundPercent: number }[];
};

export type SecurityDepositTerm = { readonly text: string; readonly version: string; readonly sha256: string };

function daysWord(days: number): string {
  return days === 1 ? '1 dia' : `${days} dias`;
}

function describeBand(band: SecurityDepositTermParams['cancellationBands'][number]): string {
  const notice = band.minDaysBeforeCheckIn === 0 ? 'Com menos antecedência, até o dia da entrada' : `Com ${daysWord(band.minDaysBeforeCheckIn)} ou mais de antecedência da entrada`;
  return `   - ${notice}: ${band.refundPercent === 0 ? 'sem devolução' : `devolução de ${band.refundPercent}% do valor pago da estadia`}.`;
}

// The product's term, filled with the company's data (never a client's name in code). The text is the contract: its hash is the version the guest accepts,
// so any change of amount, deadline or rules is a new version and an old acceptance keeps pointing at the exact text it accepted.
export function buildSecurityDepositTerm(params: SecurityDepositTermParams): SecurityDepositTerm {
  const amount = formatMoney(params.amountCents);
  const deadline = daysWord(params.cancellationDeadlineDays);
  const extra = params.guestRules.trim();
  const lines = [
    `TERMO DE CAUÇÃO E POLÍTICA DE CANCELAMENTO — ${params.companyName}`,
    '',
    `1. Esta reserva foi feita a menos de ${deadline} da data de entrada, ou seja, já dentro do prazo de cancelamento de ${params.companyName}.`,
    `2. Por isso, além do valor da estadia, é cobrada uma caução de ${amount}, por Pix, cartão, boleto ou no balcão, separada do pagamento da estadia.`,
    '3. Política de cancelamento da estadia, que li antes de pagar:',
    ...params.cancellationBands.map(describeBand),
    '4. A caução garante o cumprimento das regras da hospedagem e cobre danos, perdas, consumo não pago e o valor da estadia caso o pagamento dela seja cancelado ou contestado depois de a hospedagem ter sido usada.',
    '5. Depois da saída, a caução é devolvida pela mesma forma de pagamento. Se houver retenção de parte ou de todo o valor, o motivo é informado por escrito.',
    '6. Declaro que os dados que informei (nome, CPF, telefone e e-mail) são meus e verdadeiros, e que sou o titular do meio de pagamento usado ou tenho autorização dele para usá-lo nesta reserva.',
    '7. Na chegada, apresento documento oficial com foto; a entrada e a saída ficam registradas pelo estabelecimento.',
    '8. Aceito que as comunicações desta reserva sejam feitas pela minha conta no site, por e-mail e por WhatsApp, e que elas valem como registro.',
    '9. Reconheço esta reserva e os pagamentos feitos para ela. Qualquer divergência será tratada primeiro diretamente com o estabelecimento, antes de pedir o cancelamento ou contestar o pagamento junto ao banco ou à operadora do cartão.',
    '10. O aceite deste termo fica registrado com data, hora, endereço de rede (IP), navegador, canal, meus dados de identificação e a versão exata do texto aceito, e pode ser apresentado ao banco ou à operadora do cartão em caso de contestação.',
    ...(extra ? ['', `Regras de ${params.companyName}:`, extra] : []),
  ];
  const text = lines.join('\n');
  const sha256 = createHash('sha256').update(text, 'utf8').digest('hex');
  return { text, version: sha256.slice(0, SECURITY_DEPOSIT_TERM_VERSION_LENGTH), sha256 };
}

// Content-addressed: the same text is stored once per company, and the key carries no personal data.
export function securityDepositTermObjectKey(params: { readonly tenantId: string; readonly sha256: string }): string {
  return `tenants/${params.tenantId}/security-deposit-terms/${params.sha256}.txt`;
}
