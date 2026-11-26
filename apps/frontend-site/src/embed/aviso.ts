// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import announcementStyles from '../styles/announcement.css?inline';
import { dismissAnnouncement, isAnnouncementDismissed } from '../lib/announcementDismissal';
import { ANNOUNCEMENT_FALLBACK_CONDITIONS } from '../lib/constants';
import { isSafeUrl } from '../lib/safeUrl';

type EmbeddedAnnouncement = {
  title: string;
  message: string;
  discountText: string;
  conditions: string;
  buttonLabel: string;
  buttonUrl: string;
  startsOn: string;
};

const DEFAULT_LOGO_PATH = '/reservas/logo.svg';

const FOCUSABLE = 'a[href], button:not([disabled])';
const SLUG_PATTERN = /^[a-z0-9-]{1,64}$/;

function createElementWith(tag: string, className: string, text?: string): HTMLElement {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function buildDialog(announcement: EmbeddedAnnouncement, logoUrl: string, close: () => void): { overlay: HTMLElement; dialog: HTMLElement } {
  const overlay = createElementWith('div', 'ann-overlay');
  const dialog = createElementWith('div', 'ann-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'ann-title');
  dialog.tabIndex = -1;
  const inner = createElementWith('div', 'ann-inner');

  const logo = document.createElement('img');
  logo.className = 'ann-logo';
  logo.src = logoUrl;
  logo.alt = '';
  logo.setAttribute('aria-hidden', 'true');
  const title = createElementWith('h2', 'ann-title', announcement.title);
  title.id = 'ann-title';
  inner.append(logo, title, createElementWith('p', 'ann-message', announcement.message));
  if (announcement.discountText.trim() !== '') inner.append(createElementWith('p', 'ann-badge', announcement.discountText));
  const conditions = announcement.conditions.trim() === '' ? ANNOUNCEMENT_FALLBACK_CONDITIONS : announcement.conditions;
  inner.append(createElementWith('p', 'ann-conditions', `Condições: ${conditions}`));

  const label = announcement.buttonLabel.trim() === '' ? 'Entendi' : announcement.buttonLabel;
  const hasLink = announcement.buttonUrl.trim() !== '' && isSafeUrl(announcement.buttonUrl);
  const action = hasLink ? document.createElement('a') : document.createElement('button');
  action.className = 'ann-button';
  action.textContent = label;
  if (action instanceof HTMLAnchorElement) action.href = announcement.buttonUrl;
  else action.type = 'button';
  action.addEventListener('click', close);
  inner.append(action);

  dialog.append(inner);
  overlay.append(dialog);
  overlay.addEventListener('mousedown', (event) => {
    if (event.target === overlay) close();
  });
  return { overlay, dialog };
}

function showAnnouncement(announcement: EmbeddedAnnouncement, logoUrl: string): void {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = announcementStyles;
  const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;

  function close(): void {
    dismissAnnouncement(announcement);
    document.removeEventListener('keydown', handleKeyDown, true);
    host.remove();
    previouslyFocused?.focus();
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = Array.from(shadow.querySelectorAll<HTMLElement>(FOCUSABLE));
    const first = items[0];
    const last = items[items.length - 1];
    if (first === undefined || last === undefined) return;
    const isOutside = shadow.activeElement === null;
    if (event.shiftKey && (isOutside || shadow.activeElement === first)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (isOutside || shadow.activeElement === last)) {
      event.preventDefault();
      first.focus();
    }
  }

  const { overlay, dialog } = buildDialog(announcement, logoUrl, close);
  shadow.append(style, overlay);
  document.body.appendChild(host);
  document.addEventListener('keydown', handleKeyDown, true);
  (dialog.querySelector<HTMLElement>(FOCUSABLE) ?? dialog).focus();
}

async function fetchDeploymentTenantSlug(origin: string): Promise<string> {
  const response = await fetch(`${origin}/v1/public/site-config`);
  if (!response.ok) return '';
  const envelope = (await response.json()) as { data?: { tenantSlug?: string } };
  return envelope.data?.tenantSlug ?? '';
}

async function run(): Promise<void> {
  const script = document.currentScript;
  if (!(script instanceof HTMLScriptElement) || script.src === '') return;
  const origin = new URL(script.src).origin;
  const tenant = script.dataset.tenant ?? (await fetchDeploymentTenantSlug(origin));
  if (!SLUG_PATTERN.test(tenant)) return;
  const response = await fetch(`${origin}/v1/public/${tenant}/site`);
  if (!response.ok) return;
  const envelope = (await response.json()) as { data?: { announcement?: EmbeddedAnnouncement | null; brand?: { logoUrl?: string | null } } };
  const announcement = envelope.data?.announcement;
  if (announcement === null || announcement === undefined) return;
  if (isAnnouncementDismissed(announcement)) return;
  if (document.body === null) await new Promise<void>((resolve) => document.addEventListener('DOMContentLoaded', () => resolve(), { once: true }));
  showAnnouncement(announcement, `${origin}${envelope.data?.brand?.logoUrl ?? DEFAULT_LOGO_PATH}`);
}

try {
  run().catch(() => undefined);
} catch {
  // never throw into the host page
}
