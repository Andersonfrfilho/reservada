// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FiscalEnvironment } from './invoices.constant';

// What the issuer needs to know about the company; the certificate is opened by the adapter inside each call and never appears here.
export type IssuerCompany = {
  readonly tenantId: string;
  readonly environment: FiscalEnvironment;
  readonly taxId: string;
  readonly municipalityIbgeCode: string;
  readonly simplesOption: '1' | '2' | '3';
  readonly simplesRegime: '1' | '2' | '3';
  readonly dpsSeries: string;
};

export type IssueInvoiceParams = {
  readonly company: IssuerCompany;
  readonly dpsNumber: string;
  // The document goes to the issuer only; it is never stored or logged by this application.
  readonly taker: { readonly document: string; readonly name: string; readonly email?: string | undefined };
  readonly service: {
    readonly nationalTaxCode: string;
    readonly municipalTaxCode?: string | undefined;
    readonly nbsCode?: string | undefined;
    readonly description: string;
    readonly amountCents: number;
    readonly issRatePercent?: string | undefined;
    readonly isIssRetained: boolean;
    // IBS/CBS group (cIndOp, CST, cClassTrib, indFinal) from Empresa > Fiscal, sent where the layout has the reform fields; false = the company sends no group.
    readonly reform: { readonly operationIndicator: string; readonly taxSituation: string; readonly taxClassification: string; readonly finalConsumer: string } | false;
  };
};

export type IssueInvoiceOutcome =
  | { readonly kind: 'authorized'; readonly accessKey: string | undefined; readonly number: string | undefined; readonly xml: string }
  | { readonly kind: 'rejected'; readonly code: string; readonly message: string }
  // The note may have been born (network, 5xx, duplicate DPS): the caller reconciles, never issues a second one.
  | { readonly kind: 'ambiguous'; readonly code: string; readonly message: string; readonly accessKey?: string | undefined };

export type ConsultInvoiceOutcome =
  | { readonly kind: 'authorized' | 'cancelled'; readonly accessKey: string; readonly number: string; readonly xml: string }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'unavailable' };

export type CancelInvoiceOutcome = { readonly kind: 'cancelled' } | { readonly kind: 'rejected'; readonly code: string; readonly message: string } | { readonly kind: 'unavailable' };

export interface ServiceInvoiceIssuerPort {
  issue(params: IssueInvoiceParams): Promise<IssueInvoiceOutcome>;
  consult(params: { readonly company: IssuerCompany; readonly accessKey: string }): Promise<ConsultInvoiceOutcome>;
  // The access key of the note issued from a DPS number (the national system answers it for a DPS already received); undefined when there is none or it cannot be read.
  findAccessKeyByDps(params: { readonly company: IssuerCompany; readonly dpsNumber: string }): Promise<string | undefined>;
  cancel(params: { readonly company: IssuerCompany; readonly accessKey: string; readonly reason: string }): Promise<CancelInvoiceOutcome>;
  // Checks the certificate and the connection; issues nothing.
  testConnection(params: { readonly company: IssuerCompany }): Promise<{ readonly ok: boolean; readonly message: string }>;
}
