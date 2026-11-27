// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { escapeEmailHtml, renderEmailLogoHtml, type EmailLogo } from '@adatechnology/notification-contracts';

const FONT = 'font-family:Arial,Helvetica,sans-serif';
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
export const DEFAULT_BRAND_COLOR = '#2f5d4a';

export function safeBrandColor(color: string | undefined): string {
  return color && HEX_COLOR.test(color) ? color : DEFAULT_BRAND_COLOR;
}

// System-built HTML (rule: variables that need HTML are assembled here, escaped, never typed by whoever edits the model).
export function buildHeaderHtml(params: { readonly tenantName: string; readonly brandColor: string; readonly logo: EmailLogo }): string {
  const logo = renderEmailLogoHtml({ displayName: params.tenantName, logo: params.logo });
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${params.brandColor}"><tr><td style="padding:16px 28px" width="56">${logo}</td><td style="padding:16px 28px 16px 0;${FONT};font-size:18px;color:#ffffff"><strong>${escapeEmailHtml(params.tenantName)}</strong></td></tr></table>`;
}

export type MailButton = { readonly label: string; readonly url: string };

export function buildButtonsHtml(params: { readonly buttons: readonly MailButton[]; readonly brandColor: string }): string {
  return params.buttons.map((button) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 10px"><tr><td style="background:${params.brandColor}"><a href="${escapeEmailHtml(button.url)}" style="display:inline-block;padding:12px 22px;${FONT};font-size:15px;color:#ffffff;text-decoration:none"><strong>${escapeEmailHtml(button.label)}</strong></a></td></tr></table>`).join('');
}

export function buildFooterHtml(params: { readonly tenantName: string; readonly note?: string }): string {
  const note = params.note ? `<br>${escapeEmailHtml(params.note)}` : '';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:18px 28px;border-top:1px solid #e3e0d8;${FONT};font-size:12px;line-height:18px;color:#6b756f">${escapeEmailHtml(params.tenantName)}${note}</td></tr></table>`;
}

// The three HTML variables the system builds for every e-mail; sending and the editor preview both come through here, so they cannot drift apart.
export function buildSystemHtmlVariables(params: { readonly tenantName: string; readonly brandColor: string; readonly logo: EmailLogo; readonly buttons: readonly MailButton[]; readonly buttonHtml?: string | undefined }): { readonly logoHtml: string; readonly buttonHtml: string; readonly footerHtml: string } {
  return {
    logoHtml: buildHeaderHtml({ tenantName: params.tenantName, brandColor: params.brandColor, logo: params.logo }),
    buttonHtml: params.buttonHtml ?? buildButtonsHtml({ buttons: params.buttons, brandColor: params.brandColor }),
    footerHtml: buildFooterHtml({ tenantName: params.tenantName }),
  };
}
