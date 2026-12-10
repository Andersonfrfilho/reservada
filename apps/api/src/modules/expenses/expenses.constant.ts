// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Accounts to pay come from the SDK (`@adatechnology/expense-module`); these are the host's mounting choices.
export const EXPENSES_BASE_PATH = '/v1';
export const EXPENSES_READ_SCOPE = 'expenses:read';
export const EXPENSES_WRITE_SCOPE = 'expenses:write';
export const EXPENSE_TIME_ZONE = 'America/Sao_Paulo';

export const EXPENSE_ATTACHMENT_FILE_PATH = '/v1/expense-attachment-files';
export const EXPENSE_ATTACHMENT_LINK_LIFETIME_MS = 5 * 60_000;
export const EXPENSE_ATTACHMENT_SIGNING_CONTEXT = 'expense-attachment-file';
export const EXPENSE_ATTACHMENT_MAXIMUM_BYTES = 10 * 1024 * 1024;
export const EXPENSE_ATTACHMENTS_PER_EXPENSE = 20;
// Bills, receipts and invoices: PDF, photo of the paper, XML of the NF-e.
export const EXPENSE_ATTACHMENT_MIME_TYPES: ReadonlySet<string> = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/xml', 'text/xml']);
