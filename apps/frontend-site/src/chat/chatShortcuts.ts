// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

// The quick replies of the chat (SDK 0.2.0 draws them as a block that is always open) live behind a lightning button next to
// the message field. The block opens by itself every time the bot offers a new set of options (so the visitor always sees what
// to tap next, e.g. the menu after a new "Oi"), closes when one is chosen or when the button is tapped again, and stays as the
// visitor left it while the same options are redrawn.
// Works on the open shadow root; the SDK keeps rendering `.options` and `hidden` as before.

export const SHORTCUTS_CSS = `.options:not(.shortcuts-open) { display: none; }
.shortcuts-button { position: relative; flex: none; }
.shortcuts-button[hidden] { display: none; }
.shortcuts-button[aria-expanded="true"] { background: var(--teal-dark, var(--ada-blue)); color: var(--on-primary, #fff); }
.shortcuts-button svg { fill: currentColor; stroke: none; }
.shortcuts-button[data-has-news="true"]::after {
  content: ''; position: absolute; top: 2px; right: 2px; width: 9px; height: 9px; border-radius: 50%;
  background: var(--amber, #f5a524); border: 2px solid var(--ada-surface, #fff);
}`;

const BOLT_PATH = 'M13 2 4 14h6l-1 8 9-12h-6z';
const SVG_NS = 'http://www.w3.org/2000/svg';

function buildBoltIcon(): SVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', BOLT_PATH);
  svg.append(path);
  return svg;
}

export function attachShortcuts(root: ShadowRoot, label: string): (() => void) | undefined {
  const composer = root.querySelector<HTMLElement>('.composer');
  const options = root.querySelector<HTMLElement>('.options');
  if (!composer || !options) return undefined;
  if (!options.id) options.id = 'chat-shortcuts';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'icon-button shortcuts-button';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.setAttribute('aria-controls', options.id);
  button.append(buildBoltIcon());
  composer.prepend(button);

  let lastSignature = '';
  const setOpen = (isOpen: boolean): void => {
    options.classList.toggle('shortcuts-open', isOpen);
    button.setAttribute('aria-expanded', String(isOpen));
    if (isOpen) button.removeAttribute('data-has-news');
  };
  const sync = (): void => {
    const hasOptions = !options.hidden && options.children.length > 0;
    button.hidden = !hasOptions;
    if (!hasOptions) { lastSignature = ''; setOpen(false); return; }
    const signature = Array.from(options.children, (child) => child.textContent ?? '').join('|');
    if (signature !== lastSignature) { lastSignature = signature; setOpen(true); }
  };
  const onButton = (): void => setOpen(!options.classList.contains('shortcuts-open'));
  const onOption = (event: Event): void => { if ((event.target as HTMLElement).closest('.option')) setOpen(false); };

  button.addEventListener('click', onButton);
  options.addEventListener('click', onOption);
  const observer = new MutationObserver(sync);
  observer.observe(options, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  setOpen(false);
  sync();
  return () => {
    observer.disconnect();
    button.removeEventListener('click', onButton);
    options.removeEventListener('click', onOption);
    button.remove();
    options.classList.remove('shortcuts-open');
  };
}
