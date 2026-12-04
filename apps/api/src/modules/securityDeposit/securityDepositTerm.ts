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
};

export type SecurityDepositTerm = { readonly text: string; readonly version: string; readonly sha256: string };

function daysWord(days: number): string {
  return days === 1 ? '1 dia' : `${days} dias`;
}

// The product's term, filled with the company's data (never a client's name in code). The text is the contract: its hash is the version the guest accepts,
// so any change of amount, deadline or rules is a new version and an old acceptance keeps pointing at the exact text it accepted.
export function buildSecurityDepositTerm(params: SecurityDepositTermParams): SecurityDepositTerm {
  const amount = formatMoney(params.amountCents);
  const deadline = daysWord(params.cancellationDeadlineDays);
  const extra = params.guestRules.trim();
  const lines = [
    `TERMO DE CAUÇÃO — ${params.companyName}`,
    '',
    `1. Esta reserva foi feita a menos de ${deadline} da data de entrada, ou seja, já dentro do prazo de cancelamento de ${params.companyName}.`,
    `2. Por isso, além do valor da estadia, é cobrada uma caução de ${amount}, por Pix, cartão, boleto ou no balcão, separada do pagamento da estadia.`,
    '3. A caução garante o cumprimento das regras da hospedagem e cobre danos, perdas, consumo não pago e o valor da estadia caso o pagamento dela seja cancelado ou contestado depois da hospedagem.',
    '4. Depois da saída, a caução é devolvida pela mesma forma de pagamento. Se houver retenção de parte ou de todo o valor, o motivo é informado por escrito.',
    '5. Declaro que reconheço a reserva e os pagamentos feitos para ela, e que qualquer divergência será tratada primeiro diretamente com o estabelecimento, antes de qualquer pedido de cancelamento ou contestação junto ao banco ou à operadora do cartão.',
    '6. O aceite deste termo fica registrado com data, hora, endereço de rede (IP), canal e a versão do texto aceito.',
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
