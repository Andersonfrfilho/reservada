// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import {
  FiscalConnectionError, FiscalTimeoutError, NFSE_NACIONAL_ACCESS_KEY_PATTERN, NFSE_NACIONAL_BASE_URL, NfseNacionalProvider, isAmbiguousNfseNacionalFailure, loadNfseNacionalCertificate, resolveNfseNacionalLayout,
  type EmitFiscalParams, type FiscalResult, type NfseNacionalConfig, type NfseNacionalData, type NfseNacionalTransport,
} from '@adatechnology/fiscal-provider';
import { z } from 'zod';

import type { CertificateService } from '@/modules/company/certificate.service';
import { createLogger } from '@/shared/logging/logger';

import { CERTIFICATE_MISSING_TEXT, INVOICE_REASON_MAXIMUM_LENGTH, type FiscalEnvironment } from './invoices.constant';
import type {
  CancelInvoiceOutcome, ConsultInvoiceOutcome, IssueInvoiceOutcome, IssueInvoiceParams, IssuerCompany, ServiceInvoiceIssuerPort,
} from './serviceInvoiceIssuer.port';

const logger = createLogger('nfse-nacional-issuer');
// The access key has 50 characters, digits or capital letters, never delimited by other letters or digits.
const ACCESS_KEY_IN_TEXT = /(?<![0-9A-Za-z])[0-9A-Z]{50}(?![0-9A-Za-z])/u;
const REQUEST_TIMEOUT_MS = 30_000;
// The Sefin refuses (E0008) an emission date later than its own clock; ours may be ahead by a few minutes.
const EMISSION_SAFETY_MARGIN_MS = 5 * 60_000;
const CERTIFICATE_MISSING_CODE = 'NO_CERTIFICATE';
const CERTIFICATE_INVALID_CODE = 'CERTIFICATE_INVALID';
const PREPARATION_FAILED_CODE = 'PREPARATION_FAILED';
const NETWORK_FAILURE_CODE = 'NETWORK_FAILURE';
const CERTIFICATE_INVALID_TEXT = 'O certificado digital A1 guardado não abriu (arquivo ou senha). Envie o certificado de novo em Empresa > Certificado.';
const PREPARATION_FAILED_TEXT = 'Não foi possível montar ou assinar a nota com os dados fiscais atuais; nada foi enviado. Confira Empresa > Fiscal e o certificado.';
// Errors of the request itself, after it may have left: timeouts, aborts, resets. Anything else is thrown before sending.
const TRANSPORT_ERROR_NAMES: ReadonlySet<string> = new Set(['TimeoutError', 'AbortError']);
const DEFAULT_CANCEL_MOTIVE = '9';
const dpsLookupSchema = z.object({ chaveAcesso: z.string().regex(NFSE_NACIONAL_ACCESS_KEY_PATTERN) });

export type NfseNacionalIssuerDependencies = {
  // Only `openForProvider` is used: the opened file and password live inside one call and go nowhere else.
  readonly certificates: Pick<CertificateService, 'openForProvider'>;
  // Tests inject this; production uses the SDK's own mTLS transport (server certificate checked) and, for the DPS lookup the SDK does not expose, a plain mTLS GET.
  readonly transport?: NfseNacionalTransport | undefined;
  readonly baseUrl?: string | undefined;
  readonly now?: (() => Date) | undefined;
};

// Money in cents becomes the reais text the national layout wants, by integer arithmetic only.
export function formatReais(cents: number): string {
  return `${Math.trunc(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}

// The Sefin message can echo a name, a document or an e-mail: those never reach the database or the logs.
export function sanitizeIssuerMessage(message: string | undefined): string {
  const cleaned = (message ?? '').replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/gu, '[e-mail]')
    .replace(/[0-9A-Z]{2}\.[0-9A-Z]{3}\.[0-9A-Z]{3}\/[0-9A-Z]{4}-?\d{2}/gu, '[documento]').replace(/\d{3}\.\d{3}\.\d{3}-?\d{2}/gu, '[documento]')
    .replace(/\d{11,}/gu, '[número]').replace(/\s+/gu, ' ').trim();
  return cleaned.length > INVOICE_REASON_MAXIMUM_LENGTH ? `${cleaned.slice(0, INVOICE_REASON_MAXIMUM_LENGTH)}…` : cleaned;
}

// Whether the DPS of this environment carries the IBS/CBS group: the SDK decides (the config here never sets `camposReformaTributaria`), only the environment matters.
export function nfseNacionalSendsReformFields(environment: FiscalEnvironment): boolean {
  return resolveNfseNacionalLayout({ model: 'nfse-nacional', environment } as NfseNacionalConfig).camposReformaTributaria;
}

// The four codes go as they are (the SDK has no default and refuses a missing or malformed one by name); an empty one is left out so that refusal names it.
function ibsCbsOf(reform: IssueInvoiceParams['service']['reform']): NonNullable<NfseNacionalData['ibscbs']> {
  if (reform === false) return false;
  const finalConsumer = reform.finalConsumer === '0' || reform.finalConsumer === '1' ? reform.finalConsumer : undefined;
  return {
    ...(reform.operationIndicator ? { indicadorOperacao: reform.operationIndicator } : {}), ...(reform.taxSituation ? { cst: reform.taxSituation } : {}),
    ...(reform.taxClassification ? { classificacaoTributaria: reform.taxClassification } : {}), ...(finalConsumer ? { indicadorFinal: finalConsumer } : {}),
  } as NonNullable<NfseNacionalData['ibscbs']>;
}

// The id of the DPS the way the national system builds it: DPS + city + inscription type (2 = CNPJ) + CNPJ + series (5) + number (15).
export function buildDpsId(params: { readonly company: IssuerCompany; readonly dpsNumber: string }): string {
  const { company } = params;
  return `DPS${company.municipalityIbgeCode}2${company.taxId}${company.dpsSeries.padStart(5, '0')}${params.dpsNumber.padStart(15, '0')}`;
}

// Only the DPS lookup uses this: the SDK's default transport is not exported. Server-certificate verification stays on.
function dpsLookupTransport(): NfseNacionalTransport {
  return (url, init, certificate, timeoutMs) => fetch(url, {
    method: init.method, headers: init.headers, ...(init.body === undefined ? {} : { body: init.body }), signal: AbortSignal.timeout(timeoutMs),
    // Bun's mTLS extension; certificate verification stays on.
    tls: { cert: certificate.certificatePem, key: certificate.privateKeyPem },
  } as RequestInit);
}


// Whether an exception from `emit` may have happened after the DPS left: the SDK's own network errors, a timeout or abort, or anything the transport itself threw.
function isAfterSending(params: { readonly error: unknown; readonly hasTransportRun: boolean }): boolean {
  const { error } = params;
  if (params.hasTransportRun) return true;
  if (error instanceof FiscalConnectionError || error instanceof FiscalTimeoutError) return true;
  return error instanceof Error && TRANSPORT_ERROR_NAMES.has(error.name);
}

export function createNfseNacionalIssuer(dependencies: NfseNacionalIssuerDependencies): ServiceInvoiceIssuerPort {
  // Without an injected transport the SDK's default one is used (mTLS with the client certificate, server certificate validated).
  const options = { ...(dependencies.transport ? { transport: dependencies.transport } : {}), ...(dependencies.now ? { clock: dependencies.now } : {}) };

  // An injected transport is wrapped to know if the request was handed to it (then the note may exist); the SDK's default one raises its own network errors.
  function trackedOptions(): { readonly options: typeof options; readonly hasRun: () => boolean } {
    let hasRun = false;
    const { transport } = dependencies;
    if (!transport) return { options, hasRun: () => false };
    const tracked: NfseNacionalTransport = (url, init, certificate, timeoutMs) => {
      hasRun = true;
      return transport(url, init, certificate, timeoutMs);
    };
    return { options: { ...options, transport: tracked }, hasRun: () => hasRun };
  }

  // The certificate is opened here, for this call only; a company without one is a rejection the caller can show, not an exception.
  async function open(company: IssuerCompany): Promise<{ readonly pfxBase64: string; readonly password: string } | undefined> {
    const opened = await dependencies.certificates.openForProvider(company.tenantId);
    return opened ? { pfxBase64: Buffer.from(opened.pfx).toString('base64'), password: opened.password } : undefined;
  }

  function configOf(params: { readonly company: IssuerCompany; readonly pfxBase64: string; readonly password: string }): NfseNacionalConfig {
    const { company } = params;
    return {
      model: 'nfse-nacional', environment: company.environment, cnpj: company.taxId, certificadoBase64: params.pfxBase64, certificadoSenha: params.password,
      codigoMunicipioEmissor: company.municipalityIbgeCode, opcaoSimplesNacional: company.simplesOption, serieDps: company.dpsSeries, timeoutMs: REQUEST_TIMEOUT_MS,
      ...(company.simplesOption === '3' ? { regimeApuracaoSimples: company.simplesRegime } : {}),
      ...(dependencies.baseUrl ? { baseUrl: dependencies.baseUrl } : {}),
    };
  }

  function dataOf(params: IssueInvoiceParams): NfseNacionalData {
    const { service, taker, company } = params;
    return {
      numeroDps: params.dpsNumber,
      dataEmissao: new Date((dependencies.now?.() ?? new Date()).getTime() - EMISSION_SAFETY_MARGIN_MS),
      tomador: { documento: taker.document, nome: taker.name, ...(taker.email ? { email: taker.email } : {}) },
      servico: {
        codigoTributacaoNacional: service.nationalTaxCode, descricao: service.description, codigoMunicipioPrestacao: company.municipalityIbgeCode, valor: formatReais(service.amountCents),
        ...(service.municipalTaxCode ? { codigoTributacaoMunicipal: service.municipalTaxCode } : {}), ...(service.nbsCode ? { codigoNbs: service.nbsCode } : {}),
      },
      // Simples (ME/EPP) taxpayers send no rate; the others send the company's ISSQN rate.
      ...(company.simplesOption === '3' ? {} : { issqn: { tipo: '1' as const, retido: service.isIssRetained, ...(service.issRatePercent ? { aliquota: service.issRatePercent } : {}) } }),
      ...(nfseNacionalSendsReformFields(company.environment) ? { ibscbs: ibsCbsOf(service.reform) } : {}),
    };
  }

  function outcomeOfFailure(result: FiscalResult): IssueInvoiceOutcome {
    const code = result.errorCode ?? '';
    const message = sanitizeIssuerMessage(result.errorMessage);
    // The SDK counts E0014 (DPS already converted: the note EXISTS) as ambiguous, so it is adopted, never treated as a rejection.
    if (isAmbiguousNfseNacionalFailure(result)) {
      const accessKey = ACCESS_KEY_IN_TEXT.exec(`${result.errorMessage ?? ''} ${JSON.stringify(result.rawResponse ?? '')}`)?.[0];
      return { kind: 'ambiguous', code: code || NETWORK_FAILURE_CODE, message, ...(accessKey ? { accessKey } : {}) };
    }
    return { kind: 'rejected', code, message };
  }

  return {
    async issue(params) {
      const certificate = await open(params.company);
      if (!certificate) return { kind: 'rejected', code: CERTIFICATE_MISSING_CODE, message: CERTIFICATE_MISSING_TEXT };
      try {
        loadNfseNacionalCertificate(certificate.pfxBase64, certificate.password);
      } catch (error: unknown) {
        logger.warn('certificate did not open', { error: error instanceof Error ? error.name : 'unknown' });
        return { kind: 'rejected', code: CERTIFICATE_INVALID_CODE, message: CERTIFICATE_INVALID_TEXT };
      }
      const tracking = trackedOptions();
      const provider = new NfseNacionalProvider(tracking.options);
      try {
        const emit = {
          referenceId: params.dpsNumber, items: [], payments: [], totalAmount: params.service.amountCents / 100, discountAmount: 0,
          config: configOf({ company: params.company, ...certificate }), nfseNacionalData: dataOf(params),
        } as unknown as EmitFiscalParams;
        const result = await provider.emit(emit);
        if (!result.success) return outcomeOfFailure(result);
        return { kind: 'authorized', accessKey: result.chaveAcesso, number: result.numeroDocumento === undefined ? undefined : String(result.numeroDocumento), xml: result.xmlAutorizado ?? '' };
      } catch (error: unknown) {
        // Only the error's name is kept (the text can carry the certificate path or a document).
        logger.warn('issue call failed', { error: error instanceof Error ? error.name : 'unknown' });
        // A network or TLS failure after the request may have left: the note could exist. A failure before sending is a plain rejection a person can fix.
        if (isAfterSending({ error, hasTransportRun: tracking.hasRun() })) return { kind: 'ambiguous', code: NETWORK_FAILURE_CODE, message: 'Falha de rede ao falar com o Sistema Nacional.' };
        return { kind: 'rejected', code: PREPARATION_FAILED_CODE, message: PREPARATION_FAILED_TEXT };
      }
    },

    async consult(params) {
      const certificate = await open(params.company);
      if (!certificate) return { kind: 'unavailable' } satisfies ConsultInvoiceOutcome;
      try {
        const result = await new NfseNacionalProvider(options).consult({ config: configOf({ company: params.company, ...certificate }), chaveAcesso: params.accessKey });
        if (result.status === 'authorized' || result.status === 'cancelled') return { kind: result.status, accessKey: result.chaveAcesso, number: result.numeroDocumento, xml: result.xmlAutorizado };
        return result.status === 'not_found' ? { kind: 'not_found' } : { kind: 'unavailable' };
      } catch (error: unknown) {
        logger.warn('consult call failed', { error: error instanceof Error ? error.name : 'unknown' });
        return { kind: 'unavailable' };
      }
    },

    async findAccessKeyByDps(params) {
      const certificate = await open(params.company);
      if (!certificate) return undefined;
      try {
        const config = configOf({ company: params.company, ...certificate });
        const transport = dependencies.transport ?? dpsLookupTransport();
        const base = (dependencies.baseUrl ?? NFSE_NACIONAL_BASE_URL[params.company.environment]).replace(/\/+$/u, '');
        const response = await transport(`${base}/dps/${buildDpsId(params)}`, { method: 'GET', headers: { Accept: 'application/json' } }, loadNfseNacionalCertificate(config.certificadoBase64, config.certificadoSenha), REQUEST_TIMEOUT_MS);
        if (response.status !== 200) return undefined;
        const parsed = dpsLookupSchema.safeParse(await response.json().catch(() => undefined));
        return parsed.success ? parsed.data.chaveAcesso : undefined;
      } catch (error: unknown) {
        logger.warn('dps lookup failed', { error: error instanceof Error ? error.name : 'unknown' });
        return undefined;
      }
    },

    async cancel(params): Promise<CancelInvoiceOutcome> {
      const certificate = await open(params.company);
      if (!certificate) return { kind: 'unavailable' };
      try {
        const result = await new NfseNacionalProvider(options).cancel({
          chaveAcesso: params.accessKey, justificativa: params.reason, codigoCancelamento: DEFAULT_CANCEL_MOTIVE as '1', config: configOf({ company: params.company, ...certificate }),
        });
        if (result.success) return { kind: 'cancelled' };
        return isAmbiguousNfseNacionalFailure(result) ? { kind: 'unavailable' } : { kind: 'rejected', code: result.errorCode ?? '', message: sanitizeIssuerMessage(result.errorMessage) };
      } catch (error: unknown) {
        logger.warn('cancel call failed', { error: error instanceof Error ? error.name : 'unknown' });
        return { kind: 'unavailable' };
      }
    },

    async testConnection(params) {
      const certificate = await open(params.company);
      if (!certificate) return { ok: false, message: CERTIFICATE_MISSING_TEXT };
      try {
        const result = await new NfseNacionalProvider(options).testConnection({ config: configOf({ company: params.company, ...certificate }) });
        return { ok: result.ok, message: sanitizeIssuerMessage(result.message) };
      } catch (error: unknown) {
        logger.warn('connection test failed', { error: error instanceof Error ? error.name : 'unknown' });
        return { ok: false, message: 'Não foi possível testar a conexão com o Sistema Nacional.' };
      }
    },
  };
}
