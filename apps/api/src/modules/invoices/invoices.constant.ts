// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { RESERVATION_CHARGE_PURPOSE } from '@/modules/payments/reservationCharge.constant';

// NFS-e Nacional: one invoice per paid stay charge (deposit, full or balance).
export const INVOICE_STATUS = {
  PENDING: 'pending',
  AUTHORIZED: 'authorized',
  REJECTED: 'rejected',
  NEEDS_TAKER_DOCUMENT: 'needs_taker_document',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
} as const;
export type InvoiceStatus = (typeof INVOICE_STATUS)[keyof typeof INVOICE_STATUS];

// A person can issue again from any of these; `pending` is already on its way and `authorized` is done.
export const REISSUABLE_INVOICE_STATUSES: ReadonlySet<string> = new Set([INVOICE_STATUS.REJECTED, INVOICE_STATUS.NEEDS_TAKER_DOCUMENT, INVOICE_STATUS.FAILED]);
// A note of the earlier issuer (Asaas, `provider_invoice_id` set) is never issued again here: it may exist at the city already.
export function isReissuableInvoice(row: { readonly status: string; readonly providerInvoiceId: string | null }): boolean {
  return REISSUABLE_INVOICE_STATUSES.has(row.status) && row.providerInvoiceId === null;
}

// A cancelled note of the test environment (no fiscal value) can be replaced by a new one; a cancelled real note never is from here.
export function isReplaceableInvoice(row: { readonly status: string; readonly providerInvoiceId: string | null; readonly environment: string | null }): boolean {
  return row.status === INVOICE_STATUS.CANCELLED && row.providerInvoiceId === null && row.environment === FISCAL_ENVIRONMENT.HOMOLOGATION;
}

export const INVOICE_ORIGIN = { AUTO: 'auto', STAFF: 'staff' } as const;

export const FISCAL_ENVIRONMENT = { HOMOLOGATION: 'homologacao', PRODUCTION: 'producao' } as const;
export type FiscalEnvironment = (typeof FISCAL_ENVIRONMENT)[keyof typeof FISCAL_ENVIRONMENT];

// The stay charges a note is issued for. The security deposit is never the company's revenue and refunds issue nothing.
export const INVOICED_CHARGE_PURPOSES: ReadonlySet<string> = new Set([RESERVATION_CHARGE_PURPOSE.DEPOSIT, RESERVATION_CHARGE_PURPOSE.FULL, RESERVATION_CHARGE_PURPOSE.BALANCE]);

export const INVOICE_STORAGE_FOLDER = 'invoices';
export const INVOICE_FILE_KIND = { PDF: 'pdf', XML: 'xml' } as const;
export type InvoiceFileKind = (typeof INVOICE_FILE_KIND)[keyof typeof INVOICE_FILE_KIND];
export const INVOICE_FILE_CONTENT_TYPE: Readonly<Record<InvoiceFileKind, string>> = { pdf: 'application/pdf', xml: 'application/xml' };

// Total runs of the `issue_invoice` job before the invoice is left `failed` for a person (network or ambiguous answers only).
export const INVOICE_JOB_MAX_ATTEMPTS = 6;
export const INVOICE_REASON_MAXIMUM_LENGTH = 300;
export const INVOICE_CANCEL_REASON_MINIMUM_LENGTH = 15;

// Why nothing is issued (shown in the panel and kept on the invoice that could not go).
export const ISSUANCE_BLOCK = { DISABLED: 'disabled', INCOMPLETE: 'incomplete', NO_CERTIFICATE: 'no_certificate', PRODUCTION_UNCONFIRMED: 'production_unconfirmed', PAYMENT_TEST_MODE: 'payment_test_mode' } as const;
export type IssuanceBlock = (typeof ISSUANCE_BLOCK)[keyof typeof ISSUANCE_BLOCK];
export const ISSUANCE_BLOCK_TEXT: Readonly<Record<IssuanceBlock, string>> = {
  disabled: 'A emissão automática de notas está desligada.',
  incomplete: 'Os dados fiscais da empresa estão incompletos.',
  no_certificate: 'A empresa não tem certificado digital A1 guardado.',
  production_unconfirmed: 'A emissão em produção ainda não foi confirmada pelo dono.',
  payment_test_mode: 'O gateway de pagamento está no modo de teste: nota com valor fiscal (produção) só sai para cobrança real.',
};
export const CERTIFICATE_MISSING_TEXT = ISSUANCE_BLOCK_TEXT.no_certificate;

// The fiscal fields the gate can ask for, as the owner reads them in Empresa > Fiscal.
export const FISCAL_FIELD_LABEL: Readonly<Record<string, string>> = {
  municipalityIbgeCode: 'código IBGE do município',
  nationalTaxCode: 'código de tributação nacional',
  serviceDescription: 'descrição do serviço',
  nbsCode: 'NBS',
  operationIndicatorCode: 'indicador de operação do IBS/CBS (cIndOp)',
  taxSituationCode: 'CST do IBS/CBS',
  taxClassificationCode: 'classificação tributária do IBS/CBS (cClassTrib)',
  finalConsumerIndicator: 'consumidor final do IBS/CBS (indFinal)',
};

// The reason kept on an invoice that could not go: an incomplete setup names what is missing ("Falta: …").
export function describeIssuanceBlock(params: { readonly block: IssuanceBlock; readonly missing?: readonly string[] | undefined }): string {
  const missing = params.missing ?? [];
  if (params.block !== ISSUANCE_BLOCK.INCOMPLETE || missing.length === 0) return ISSUANCE_BLOCK_TEXT[params.block];
  return `${ISSUANCE_BLOCK_TEXT.incomplete} Falta: ${missing.map((field) => FISCAL_FIELD_LABEL[field] ?? field).join(', ')}.`;
}

export const INVOICE_AUDIT_TARGET = 'service_invoice';
export const INVOICE_NOT_FOUND_LABEL = 'Nota fiscal';

// Why an invoice stopped (kept on the row, shown to the team). Never a document, a name or an e-mail.
export const INVOICE_STATUS_TEXT = {
  AMBIGUOUS_RETRY: 'Aguardando nova tentativa: o Sistema Nacional não confirmou a nota.',
  UNCONFIRMED: 'O Sistema Nacional não confirmou a nota. Confira no Portal Nacional da NFS-e antes de emitir de novo.',
  DPS_NUMBER_TAKEN: 'Número de DPS já usado por outra nota (valor ou tomador diferentes). Ajuste o próximo número da DPS em Empresa > Fiscal e emita de novo.',
  FOUND_UNREADABLE: 'Existe uma nota com este número de DPS, mas não foi possível conferir o valor e o tomador. Confira no Portal Nacional da NFS-e antes de emitir de novo.',
  AUTHORIZED_STORING: 'Nota autorizada; guardando o XML e o PDF.',
  UNEXPECTED_FAILURE: 'A emissão parou por um erro inesperado depois de todas as tentativas. Confira no Portal Nacional da NFS-e e emita de novo.',
  ENVIRONMENT_CHANGED: 'A nota foi tentada em outro ambiente (homologação/produção). Volte ao ambiente da tentativa ou confira no Portal Nacional antes de emitir de novo.',
  NEEDS_TAKER_DOCUMENT: 'Falta o CPF ou CNPJ de quem pagou.',
  CANCELLED_FOUND: 'Nota cancelada no Sistema Nacional.',
  CANCELLED: 'Nota cancelada.',
} as const;


export const INVOICE_NOTE_NOTICE = 'PDF gerado a partir do XML autorizado pelo Sistema Nacional da NFS-e.';
