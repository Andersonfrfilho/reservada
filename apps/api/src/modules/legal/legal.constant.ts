// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const LEGAL_PAGE_KIND = { PRIVACY: 'privacy', TERMS: 'terms', DELETION: 'deletion' } as const;
export type LegalPageKind = (typeof LEGAL_PAGE_KIND)[keyof typeof LEGAL_PAGE_KIND];
export const LEGAL_PAGE_KINDS: readonly LegalPageKind[] = Object.values(LEGAL_PAGE_KIND);

// Public path of each page on the site (also its URL segment in the API: /v1/public/:slug/legal-pages/:kind).
export const LEGAL_PAGE_SLUG: Readonly<Record<LegalPageKind, string>> = { privacy: 'privacidade', terms: 'termos', deletion: 'exclusao-de-dados' };

export const LEGAL_PAGE_TITLE: Readonly<Record<LegalPageKind, string>> = {
  privacy: 'Política de Privacidade',
  terms: 'Termos de Uso',
  deletion: 'Exclusão de dados',
};

// Day the generic templates were last reviewed; an owner's own text carries the day it was saved instead.
export const LEGAL_TEMPLATE_UPDATED_ON = '2026-12-07';

export const DELETION_RESPONSE_DAYS = 15;
export const LEGAL_BODY_MAXIMUM_LENGTH = 60_000;

// Names the owner may use inside a custom text; `{{name}}` is replaced with the company's own data when the page is served.
export const LEGAL_PLACEHOLDERS = [
  { name: 'displayName', description: 'Nome fantasia da empresa' },
  { name: 'legalName', description: 'Razão social (ou o nome fantasia, se não informada)' },
  { name: 'controllerIdentity', description: 'Razão social, CNPJ e endereço, em uma frase' },
  { name: 'taxId', description: 'CNPJ formatado' },
  { name: 'address', description: 'Endereço completo' },
  { name: 'city', description: 'Cidade da empresa' },
  { name: 'contactEmail', description: 'E-mail de contato' },
  { name: 'contactPhone', description: 'Telefone ou WhatsApp de contato' },
  { name: 'contactChannels', description: 'Lista com os canais de contato cadastrados' },
  { name: 'contactSentence', description: 'Os canais de contato em uma frase ("pelo e-mail … ou pelo WhatsApp …")' },
  { name: 'jurisdiction', description: 'Foro (comarca da cidade da empresa)' },
  { name: 'siteUrl', description: 'Endereço do site' },
  { name: 'accountUrl', description: 'Endereço da área do hóspede' },
  { name: 'privacyUrl', description: 'Endereço da Política de Privacidade' },
  { name: 'termsUrl', description: 'Endereço dos Termos de Uso' },
  { name: 'deletionUrl', description: 'Endereço da página de exclusão de dados' },
  { name: 'cancellationRules', description: 'Regras de cancelamento de reserva paga (prazo, faixas de devolução e limite por ano), das regras de reserva da empresa' },
  { name: 'deletionDays', description: 'Prazo em dias para atender a exclusão' },
] as const;
export type LegalPlaceholderName = (typeof LEGAL_PLACEHOLDERS)[number]['name'];
