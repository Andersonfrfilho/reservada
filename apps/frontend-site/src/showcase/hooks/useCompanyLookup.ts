// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { publicApi } from '../../api/publicApi';
import type { CompanyLookup } from '../../api/types';
import { BRAZILIAN_DOCUMENT_KIND, detectBrazilianDocumentKind, isValidBrazilianDocument, normalizeBrazilianDocument } from '../../lib/brazilianDocuments';

export type CompanyLookupState =
  | { readonly status: 'idle' }
  | { readonly status: 'invalid' }
  | { readonly status: 'loading' }
  | { readonly status: 'done'; readonly lookup: CompanyLookup };

// Looks the company up once the CNPJ is complete and valid; any failure of the lookup is "unavailable" (the booker types the legal name).
export function useCompanyLookup(maskedCnpj: string): CompanyLookupState {
  const cnpj = normalizeBrazilianDocument(maskedCnpj);
  const isComplete = cnpj.length === 14;
  const isValid = isComplete && detectBrazilianDocumentKind(cnpj) === BRAZILIAN_DOCUMENT_KIND.CNPJ && isValidBrazilianDocument(cnpj);
  const [state, setState] = useState<CompanyLookupState>({ status: 'idle' });

  useEffect(() => {
    if (!isComplete) return setState({ status: 'idle' });
    if (!isValid) return setState({ status: 'invalid' });
    let isActive = true;
    setState({ status: 'loading' });
    publicApi.lookupCompany(cnpj)
      .then((lookup) => { if (isActive) setState({ status: 'done', lookup }); })
      .catch(() => { if (isActive) setState({ status: 'done', lookup: { status: 'unavailable', cnpj, cnpjFormatted: maskedCnpj } }); });
    return () => { isActive = false; };
  }, [cnpj, isComplete, isValid, maskedCnpj]);

  return state;
}
