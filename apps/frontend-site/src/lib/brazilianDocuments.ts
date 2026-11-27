// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export {
  BRAZILIAN_DOCUMENT_KIND, detectBrazilianDocumentKind, formatBrazilianDocument, isValidBrazilianDocument, maskBrazilianDocumentForDisplay,
  maskBrazilianDocumentInput, normalizeBrazilianDocument, normalizePersonName,
} from '@adatechnology/document-intake';
export type { BrazilianDocumentKind } from '@adatechnology/document-intake';
export { formatCompanionDocumentInput, isBrazilianMobilePhone, parseCompanionDocument } from '../../../api/src/shared/text/companionDocument';
