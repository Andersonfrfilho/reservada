// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

// The robot sends the place as a Google Maps link ("📍 place name" + link). In the site chat the long link becomes a compact card:
// a small map of the spot (Google's keyless embed, the one the page already allows) and an "Open in Maps" button. The card has its final size
// from the start (a shimmering skeleton under the frame), so the conversation does not jump when the map loads.

const MAPS_LINK = /google\.com\/maps\/search\/\?(?:api=1&(?:amp;)?)?query=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/;
const MAP_ZOOM = 15;
const ENHANCED = 'data-map-card';

export const MAP_CARD_CSS = `.map-card { display: block; margin-top: 8px; width: 230px; max-width: 100%; }
.map-card-frame { position: relative; height: 140px; border-radius: 12px; overflow: hidden; background: var(--ada-border, rgba(0, 0, 0, 0.08)); }
.map-card-frame::before {
  content: ''; position: absolute; inset: 0;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.55), transparent); transform: translateX(-100%); animation: map-card-shimmer 1.4s infinite;
}
.map-card-frame.is-loaded::before { display: none; }
.map-card-frame iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; pointer-events: none; opacity: 0; transition: opacity 0.25s; }
.map-card-frame.is-loaded iframe { opacity: 1; }
.map-card-open {
  display: block; margin-top: 8px; padding: 9px 12px; border-radius: 999px; text-align: center; font-weight: 600; text-decoration: none;
  background: var(--teal-dark, var(--ada-blue)); color: var(--on-primary, #fff);
}
.bubble a.map-card-open, .bubble a.map-card-open:visited { color: #fff !important; text-decoration: none !important; }
@keyframes map-card-shimmer { to { transform: translateX(100%); } }
@media (prefers-reduced-motion: reduce) { .map-card-frame::before { animation: none; } }`;

export type MapPoint = { readonly latitude: number; readonly longitude: number };

export function parseMapsLink(href: string): MapPoint | undefined {
  const match = MAPS_LINK.exec(href);
  if (!match) return undefined;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : undefined;
}

export function embedUrlOf(params: MapPoint & { readonly locale: string }): string {
  const query = new URLSearchParams({ q: `${params.latitude},${params.longitude}`, z: String(MAP_ZOOM), hl: params.locale, output: 'embed' });
  return `https://maps.google.com/maps?${query.toString()}`;
}

function buildCard(params: { readonly link: HTMLAnchorElement; readonly point: MapPoint; readonly locale: string; readonly openLabel: string; readonly title: string }): HTMLElement {
  const card = document.createElement('div');
  card.className = 'map-card';
  const frame = document.createElement('div');
  frame.className = 'map-card-frame';
  const iframe = document.createElement('iframe');
  iframe.title = params.title;
  iframe.loading = 'lazy';
  iframe.referrerPolicy = 'no-referrer-when-downgrade';
  iframe.tabIndex = -1;
  iframe.addEventListener('load', () => frame.classList.add('is-loaded'), { once: true });
  iframe.src = embedUrlOf({ ...params.point, locale: params.locale });
  frame.append(iframe);
  const open = document.createElement('a');
  open.className = 'map-card-open';
  // The button links to the same place: without this mark it would be taken for a new link to turn into a card, again and again.
  open.setAttribute(ENHANCED, 'true');
  open.href = params.link.href;
  open.target = '_blank';
  open.rel = 'noopener noreferrer';
  open.textContent = params.openLabel;
  card.append(frame, open);
  return card;
}

export function attachMapCards(root: ShadowRoot, labels: { readonly locale: string; readonly open: string; readonly title: string }): (() => void) | undefined {
  const transcript = root.querySelector<HTMLElement>('.transcript');
  if (!transcript) return undefined;
  const enhance = (): void => {
    for (const link of transcript.querySelectorAll<HTMLAnchorElement>(`.bubble a[href*="google.com/maps/search"]:not([${ENHANCED}], .map-card-open)`)) {
      const point = parseMapsLink(link.href);
      if (!point) continue;
      link.setAttribute(ENHANCED, 'true');
      link.hidden = true;
      link.after(buildCard({ link, point, locale: labels.locale, openLabel: labels.open, title: labels.title }));
    }
  };
  const changes = new MutationObserver(enhance);
  changes.observe(transcript, { childList: true, subtree: true });
  enhance();
  return () => changes.disconnect();
}
