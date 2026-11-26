// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { SelectMenu } from './SelectMenu';

type SkinnedSelect = { readonly select: HTMLSelectElement; readonly host: HTMLElement };

function readOptions(select: HTMLSelectElement): { id: string; label: string }[] {
  return [...select.options].map((option) => ({ id: option.value, label: option.text }));
}

function SkinnedSelectMenu({ select }: { select: HTMLSelectElement }): ReactNode {
  const id = useId();
  const [, setVersion] = useState(0);
  useEffect(() => {
    const refresh = (): void => setVersion((current) => current + 1);
    const observer = new MutationObserver(refresh);
    observer.observe(select, { childList: true, subtree: true, attributes: true });
    select.addEventListener('change', refresh);
    return () => { observer.disconnect(); select.removeEventListener('change', refresh); };
  }, [select]);

  // The SDK's own <select> keeps the state: choosing here sets its value and fires the same `change` the browser would.
  function handleChange(value: string): void {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  return <SelectMenu id={id} label={select.getAttribute('aria-label') ?? 'Selecionar'} value={select.value} options={readOptions(select)} onChange={handleChange} />;
}

// SDK screens (conversations-ui, customers-ui) draw a native <select>; the panel uses its own listbox. Each native select inside is hidden and
// replaced by the panel's SelectMenu, wired back to the original so the SDK state does not change. Gone when the SDKs take a select slot.
export function SdkSelectSkin({ children }: { children: ReactNode }): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const [skins, setSkins] = useState<SkinnedSelect[]>([]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    function scan(): void {
      const current = [...(root?.querySelectorAll('select') ?? [])];
      setSkins((existing) => {
        const kept = existing.filter((skin) => root?.contains(skin.select));
        const added = current.filter((select) => !kept.some((skin) => skin.select === select)).map((select) => {
          const host = document.createElement('span');
          host.className = 'select-skin-host';
          select.after(host);
          return { select, host };
        });
        return added.length === 0 && kept.length === existing.length ? existing : [...kept, ...added];
      });
    }
    const observer = new MutationObserver(scan);
    observer.observe(root, { childList: true, subtree: true });
    scan();
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={rootRef} className="select-skin">
      {children}
      {skins.map((skin) => createPortal(<SkinnedSelectMenu select={skin.select} />, skin.host))}
    </div>
  );
}
