// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Mirrors @adatechnology/document-intake 0.2.0; replace by the package import once it is published (same module the API uses).
export {
  BRAZILIAN_DOCUMENT_KIND, detectBrazilianDocumentKind, formatBrazilianDocument, isValidBrazilianDocument, maskBrazilianDocumentForDisplay,
  maskBrazilianDocumentInput, normalizeBrazilianDocument,
} from '../../../api/src/shared/text/brazilianDocuments';
export type { BrazilianDocumentKind } from '../../../api/src/shared/text/brazilianDocuments';
export { normalizePersonName } from '../../../api/src/shared/text/personName';
export { formatCompanionDocumentInput, isBrazilianMobilePhone, parseCompanionDocument } from '../../../api/src/shared/text/companionDocument';
