// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

export const CONTENT_ADMIN_AUDIT_ORIGIN = 'panel';

export const CONTENT_ADMIN_OPERATION = { UPDATE_SETTINGS: 'updateContentSettings', RESOLVE_REPORT: 'resolvePostReport' } as const;

export const CONTENT_ADMIN_AUDIT_ACTION = { SETTINGS_UPDATED: 'content.settings.updated', REPORT_RESOLVED: 'content.report.resolved' } as const;

export const CONTENT_ADMIN_AUDIT_TARGET_KIND = { SETTINGS: 'content_settings', REPORT: 'content_report' } as const;
