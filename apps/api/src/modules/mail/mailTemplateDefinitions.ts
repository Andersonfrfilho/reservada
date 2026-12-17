// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { readFileSync } from 'node:fs';

import type { NotificationModuleConfig } from '@adatechnology/notification-module';

import { LOCALE_NATIVE_NAMES, TRANSLATED_SITE_LOCALES, type TranslatedSiteLocale } from '@/shared/i18n/siteLocales';

import { CALENDAR_ATTACHMENT_VARIABLE, INVOICE_PDF_ATTACHMENT_VARIABLE, INVOICE_XML_ATTACHMENT_VARIABLE, LOGO_ATTACHMENT_VARIABLE, MAIL_CHANNEL, MAIL_LOCALE, MAIL_TEMPLATE_KEY } from './mail.constant';
import { MAIL_VARIANT_SUBJECTS } from './mailTemplateVariants';
import catalog from './mailTemplates.json';

type TemplateDefinition = NonNullable<NotificationModuleConfig['templateDefinitions']>[number];
type TemplateVariable = TemplateDefinition['variables'][number];

const DAILY_SUMMARY_KEY = MAIL_TEMPLATE_KEY.STAFF_DAILY_SUMMARY;
type CatalogEntry = (typeof catalog)[number];

const SYSTEM_HTML_DETAILS: readonly TemplateVariable[] = [
  { name: 'logoHtml', required: true, example: '', description: 'Faixa do topo com a logo, o nome e a cor da empresa (HTML montado pelo sistema)' },
  { name: 'buttonHtml', required: false, example: '', description: 'Botão principal do e-mail, com o link certo (e links secundários); HTML montado pelo sistema' },
  { name: 'footerHtml', required: true, example: '', description: 'Rodapé com contato, endereço, WhatsApp, site, redes, aviso legal e a assinatura da plataforma (HTML montado pelo sistema)' },
  { name: 'mealsOfferHtml', required: false, example: '', description: 'Linha que oferece refeições ao hóspede (texto de Robô → Textos), só quando a empresa tem cardápio; HTML montado pelo sistema' },
  { name: 'summaryCardHtml', required: false, example: '', description: 'Cartão com o resumo da reserva: código, pacote, datas com dia da semana, pessoas, valor "a partir de" e a situação (HTML montado pelo sistema)' },
];
const DAILY_SUMMARY_TABLES: readonly TemplateVariable[] = [
  { name: 'arrivalsTableHtml', required: false, example: '', description: 'Tabela das entradas do dia (HTML montado pelo sistema)' },
  { name: 'departuresTableHtml', required: false, example: '', description: 'Tabela das saídas do dia (HTML montado pelo sistema)' },
];
const LOGO_ATTACHMENT: TemplateVariable = { name: LOGO_ATTACHMENT_VARIABLE, kind: 'attachment', required: false, example: '', description: 'Logo da empresa, embutida no e-mail' };
const CALENDAR_ATTACHMENT: TemplateVariable = { name: CALENDAR_ATTACHMENT_VARIABLE, kind: 'attachment', required: false, example: '', description: 'Convite de calendário (.ics) da reserva' };

const INVOICE_ATTACHMENTS: readonly TemplateVariable[] = [
  { name: INVOICE_PDF_ATTACHMENT_VARIABLE, kind: 'attachment', required: false, example: '', description: 'PDF (DANFSe) da nota fiscal' },
  { name: INVOICE_XML_ATTACHMENT_VARIABLE, kind: 'attachment', required: false, example: '', description: 'XML da nota fiscal autorizada' },
];

function readModel(file: string): string {
  return readFileSync(new URL(`./templates/${file}`, import.meta.url), 'utf8');
}

function toDefinition(entry: CatalogEntry, variant?: TranslatedSiteLocale): TemplateDefinition {
  const textVariables: TemplateVariable[] = entry.variables.map((variable) => ({ name: variable.name, required: false, example: variable.example, description: variable.description }));
  return {
    key: entry.key, channel: MAIL_CHANNEL, locale: variant ?? MAIL_LOCALE, label: variant ? `${entry.label} (${LOCALE_NATIVE_NAMES[variant]})` : entry.label, description: entry.description,
    subject: variant ? MAIL_VARIANT_SUBJECTS[entry.key]?.[variant] ?? entry.subject : entry.subject, body: readModel(variant ? `${variant}/${entry.file}` : entry.file),
    variables: [...textVariables, ...SYSTEM_HTML_DETAILS, ...(entry.key === DAILY_SUMMARY_KEY ? DAILY_SUMMARY_TABLES : []), LOGO_ATTACHMENT, ...(entry.calendar ? [CALENDAR_ATTACHMENT] : []), ...(entry.key === MAIL_TEMPLATE_KEY.GUEST_INVOICE_ISSUED ? INVOICE_ATTACHMENTS : [])],
  };
}

// One definition per versioned .html model in ./templates; the panel edits the saved copy, "restaurar padrão" brings the file back.
// The language variants of the guest-facing models come right after their Portuguese source, labelled "(English)", "(Español)", "(中文 (简体))" in the panel list.
export function buildMailTemplateDefinitions(): TemplateDefinition[] {
  return catalog.flatMap((entry) => [toDefinition(entry), ...(MAIL_VARIANT_SUBJECTS[entry.key] ? TRANSLATED_SITE_LOCALES.map((variant) => toDefinition(entry, variant)) : [])]);
}
