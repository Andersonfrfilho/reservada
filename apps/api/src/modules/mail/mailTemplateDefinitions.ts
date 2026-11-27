// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { readFileSync } from 'node:fs';

import type { NotificationModuleConfig } from '@adatechnology/notification-module';

import { CALENDAR_ATTACHMENT_VARIABLE, LOGO_ATTACHMENT_VARIABLE, MAIL_CHANNEL, MAIL_LOCALE } from './mail.constant';
import catalog from './mailTemplates.json';

type TemplateDefinition = NonNullable<NotificationModuleConfig['templateDefinitions']>[number];
type TemplateVariable = TemplateDefinition['variables'][number];

type CatalogEntry = (typeof catalog)[number];

const SYSTEM_HTML_DETAILS: readonly TemplateVariable[] = [
  { name: 'logoHtml', required: true, example: '', description: 'Cabeçalho com a logo e a cor da empresa (HTML montado pelo sistema)' },
  { name: 'buttonHtml', required: false, example: '', description: 'Botão de ação, com o link certo para este e-mail (HTML montado pelo sistema)' },
  { name: 'footerHtml', required: true, example: '', description: 'Rodapé com o nome e o contato da empresa (HTML montado pelo sistema)' },
];
const LOGO_ATTACHMENT: TemplateVariable = { name: LOGO_ATTACHMENT_VARIABLE, kind: 'attachment', required: false, example: '', description: 'Logo da empresa, embutida no e-mail' };
const CALENDAR_ATTACHMENT: TemplateVariable = { name: CALENDAR_ATTACHMENT_VARIABLE, kind: 'attachment', required: false, example: '', description: 'Convite de calendário (.ics) da reserva' };

function readModel(file: string): string {
  return readFileSync(new URL(`./templates/${file}`, import.meta.url), 'utf8');
}

function toDefinition(entry: CatalogEntry): TemplateDefinition {
  const textVariables: TemplateVariable[] = entry.variables.map((variable) => ({ name: variable.name, required: false, example: variable.example, description: variable.description }));
  return {
    key: entry.key, channel: MAIL_CHANNEL, locale: MAIL_LOCALE, label: entry.label, description: entry.description,
    subject: entry.subject, body: readModel(entry.file),
    variables: [...textVariables, ...SYSTEM_HTML_DETAILS, LOGO_ATTACHMENT, ...(entry.calendar ? [CALENDAR_ATTACHMENT] : [])],
  };
}

// One definition per versioned .html model in ./templates; the panel edits the saved copy, "restaurar padrão" brings the file back.
export function buildMailTemplateDefinitions(): TemplateDefinition[] {
  return catalog.map(toDefinition);
}
