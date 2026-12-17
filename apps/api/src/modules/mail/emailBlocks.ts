// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Product-agnostic e-mail blocks (tables and inline styles only, safe for Gmail, Outlook and Apple Mail): candidates for the shared e-mail package.
import { escapeEmailHtml } from '@adatechnology/notification-contracts';

export const EMAIL_FONT = 'font-family:Arial,Helvetica,sans-serif';
const EMOJI_FONT = "font-family:'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',Arial,sans-serif";
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const HTTP_URL = /^https?:\/\//i;
const MINIMUM_BUTTON_WIDTH = 220;
const BUTTON_WIDTH_PER_CHARACTER = 10;
const BUTTON_WIDTH_PADDING = 56;
const LIGHT_TEXT = '#ffffff';
const DARK_TEXT = '#16231d';
const MINIMUM_CONTRAST_WITH_WHITE = 4.5;

export type EmailTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';
export type EmailPill = { readonly label: string; readonly tone: EmailTone };
export type EmailSummaryRow = { readonly icon: string; readonly label: string; readonly value: string; readonly detail?: string | undefined; readonly isCode?: boolean | undefined; readonly isStruck?: boolean | undefined };
export type EmailLink = { readonly label: string; readonly url: string };

const PILL_COLORS: Readonly<Record<EmailTone, { readonly background: string; readonly text: string; readonly border: string }>> = {
  success: { background: '#e4f3ea', text: '#17603a', border: '#b7dcc5' },
  warning: { background: '#fdf1d6', text: '#7a4b00', border: '#f0d79b' },
  danger: { background: '#fbe5e3', text: '#9b1c14', border: '#f1bbb6' },
  info: { background: '#e3eefb', text: '#1d4f91', border: '#b9d1ee' },
  neutral: { background: '#eceee9', text: '#3a4640', border: '#d3d8d0' },
};

export function isHexColor(value: string | undefined): value is string {
  return value !== undefined && HEX_COLOR.test(value);
}

export function safeHttpUrl(url: string | undefined): string | undefined {
  return url !== undefined && HTTP_URL.test(url.trim()) ? url.trim() : undefined;
}

export function relativeLuminance(hex: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

// White on a dark brand colour, near-black on a light one: the header and the button stay readable whatever colour the company picks.
export function readableTextOn(background: string): string {
  const contrastWithWhite = 1.05 / (relativeLuminance(background) + 0.05);
  return contrastWithWhite >= MINIMUM_CONTRAST_WITH_WHITE ? LIGHT_TEXT : DARK_TEXT;
}

export function renderEmailPill(pill: EmailPill): string {
  const colors = PILL_COLORS[pill.tone];
  return `<span style="display:inline-block;padding:4px 12px;border-radius:999px;background:${colors.background};border:1px solid ${colors.border};${EMAIL_FONT};font-size:13px;line-height:18px;font-weight:bold;color:${colors.text}">${escapeEmailHtml(pill.label)}</span>`;
}

function renderSummaryRow(row: EmailSummaryRow, compact: boolean): string {
  const valueStyle = row.isCode ? "font-family:'Courier New',Courier,monospace;font-size:16px;letter-spacing:1px" : `${EMAIL_FONT};font-size:15px`;
  const decoration = row.isStruck ? 'text-decoration:line-through;color:#6b756f' : 'color:#16231d';
  const detail = row.detail ? `<br><span style="${EMAIL_FONT};font-size:13px;line-height:19px;color:#4d5a53">${escapeEmailHtml(row.detail)}</span>` : '';
  const padding = compact ? '6px 0' : '9px 0';
  return `<tr><td width="34" valign="top" style="padding:${padding};${EMOJI_FONT};font-size:18px;line-height:22px" aria-hidden="true">${escapeEmailHtml(row.icon)}</td><td valign="top" style="padding:${padding};${EMAIL_FONT};font-size:13px;line-height:22px;color:#5b6761" width="96">${escapeEmailHtml(row.label)}</td><td valign="top" style="padding:${padding};${valueStyle};line-height:22px;${decoration}"><strong>${escapeEmailHtml(row.value)}</strong>${detail}</td></tr>`;
}

// A bordered card of icon + label + value rows with an optional status pill; `compact` is the operational variant for the team.
export function renderEmailSummaryCard(params: { readonly title: string; readonly rows: readonly EmailSummaryRow[]; readonly accentColor: string; readonly pill?: EmailPill | undefined; readonly compact?: boolean | undefined }): string {
  const compact = params.compact ?? false;
  const pill = params.pill ? `<td align="right" valign="middle" style="padding:0 0 4px 12px">${renderEmailPill(params.pill)}</td>` : '';
  const header = `<tr><td colspan="3" style="padding:0 0 ${compact ? 4 : 8}px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle" style="padding:0 0 4px;${EMAIL_FONT};font-size:12px;line-height:18px;letter-spacing:1px;color:#5b6761"><strong>${escapeEmailHtml(params.title.toLocaleUpperCase())}</strong></td>${pill}</tr></table></td></tr>`;
  const rows = params.rows.map((row) => renderSummaryRow(row, compact)).join(`<tr><td colspan="3" style="height:1px;line-height:1px;font-size:1px;border-top:1px solid #e6e9e3">&nbsp;</td></tr>`);
  const pad = compact ? '14px 18px' : '20px 24px';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #dfe3dc;border-left:4px solid ${params.accentColor};border-radius:10px;background:#f8f9f6" bgcolor="#f8f9f6"><tr><td style="padding:${pad}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${header}${rows}</table></td></tr></table>`;
}

function buttonWidth(label: string): number {
  return Math.max(MINIMUM_BUTTON_WIDTH, label.length * BUTTON_WIDTH_PER_CHARACTER + BUTTON_WIDTH_PADDING);
}

// Rounded button that survives Outlook (VML fallback) and goes full width on phones (class "stack-button" in the template's media query).
export function renderEmailButton(params: { readonly label: string; readonly url: string; readonly color: string }): string {
  const url = safeHttpUrl(params.url);
  if (!url) return '';
  const href = escapeEmailHtml(url);
  const label = escapeEmailHtml(params.label);
  const textColor = readableTextOn(params.color);
  const width = buttonWidth(params.label);
  const vml = `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${href}" style="height:50px;v-text-anchor:middle;width:${width}px" arcsize="16%" strokecolor="${params.color}" fillcolor="${params.color}"><w:anchorlock/><center style="color:${textColor};${EMAIL_FONT};font-size:16px;font-weight:bold">${label}</center></v:roundrect><![endif]-->`;
  const anchor = `<!--[if !mso]><!--><a href="${href}" target="_blank" class="stack-button" style="display:inline-block;padding:14px 32px;border-radius:8px;background:${params.color};${EMAIL_FONT};font-size:16px;line-height:22px;font-weight:bold;color:${textColor};text-align:center;text-decoration:none">${label}</a><!--<![endif]-->`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="stack-button-table" align="center" style="margin:0 auto 12px"><tr><td align="center" bgcolor="${params.color}" style="border-radius:8px;background:${params.color}">${vml}${anchor}</td></tr></table>`;
}

export function renderEmailTextLinks(params: { readonly links: readonly EmailLink[]; readonly color: string }): string {
  const items = params.links.flatMap((link) => {
    const url = safeHttpUrl(link.url);
    return url ? [`<a href="${escapeEmailHtml(url)}" target="_blank" style="color:${params.color};text-decoration:underline"><strong>${escapeEmailHtml(link.label)}</strong></a>`] : [];
  });
  if (items.length === 0) return '';
  return `<p style="margin:0 0 8px;text-align:center;${EMAIL_FONT};font-size:15px;line-height:24px;color:#2b3a33">${items.join(' &nbsp;·&nbsp; ')}</p>`;
}

// The address as plain text under a button, for the mail clients that block buttons or when the reader wants to check where it goes.
export function renderEmailRawLink(params: { readonly url: string; readonly caption: string }): string {
  const url = safeHttpUrl(params.url);
  if (!url) return '';
  return `<p style="margin:10px 0 0;${EMAIL_FONT};font-size:13px;line-height:19px;color:#5b6761;word-break:break-all">${escapeEmailHtml(params.caption)}<br><span style="color:#2b3a33">${escapeEmailHtml(url)}</span></p>`;
}

export type EmailListColumn = { readonly header: string; readonly cells: readonly string[] };

// A zebra table with a header row (rows of plain text, escaped here); an empty list says so in one line.
export function renderEmailTable(params: { readonly columns: readonly string[]; readonly rows: readonly (readonly string[])[]; readonly emptyText: string }): string {
  if (params.rows.length === 0) return `<p style="margin:0;${EMAIL_FONT};font-size:15px;line-height:22px;color:#5b6761">${escapeEmailHtml(params.emptyText)}</p>`;
  const head = params.columns.map((column) => `<td style="padding:8px 10px;${EMAIL_FONT};font-size:12px;line-height:16px;letter-spacing:.5px;color:#5b6761;border-bottom:2px solid #d3d8d0"><strong>${escapeEmailHtml(column.toLocaleUpperCase())}</strong></td>`).join('');
  const body = params.rows.map((row, rowIndex) => `<tr style="background:${rowIndex % 2 === 0 ? '#ffffff' : '#f4f6f2'}">${row.map((cell, index) => `<td valign="top" style="padding:10px;${index === 0 ? "font-family:'Courier New',Courier,monospace;font-size:14px;white-space:nowrap" : `${EMAIL_FONT};font-size:14px`};line-height:20px;color:#16231d;border-bottom:1px solid #e6e9e3">${escapeEmailHtml(cell)}</td>`).join('')}</tr>`).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #dfe3dc;border-radius:8px"><tr>${head}</tr>${body}</table>`;
}
