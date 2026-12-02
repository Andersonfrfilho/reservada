// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

const ACTIVATION_OFFSET_PX = 170;

// The section whose top has passed just under the sticky header; the last one wins while scrolling down.
export function pickActiveSectionId(tops: readonly { readonly id: string; readonly top: number }[]): string | undefined {
  let active: string | undefined;
  for (const section of tops) if (section.top <= ACTIVATION_OFFSET_PX) active = section.id;
  return active;
}

export function useActiveSectionId(sectionIds: readonly string[], isEnabled: boolean): string | undefined {
  const [activeId, setActiveId] = useState<string | undefined>();
  const idsKey = sectionIds.join('|');
  useEffect(() => {
    if (!isEnabled) {
      setActiveId(undefined);
      return undefined;
    }
    function update(): void {
      const tops = idsKey.split('|').flatMap((id) => {
        const element = document.getElementById(id);
        return element === null ? [] : [{ id, top: element.getBoundingClientRect().top }];
      }).sort((left, right) => left.top - right.top);
      setActiveId(pickActiveSectionId(tops));
    }
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [idsKey, isEnabled]);
  return activeId;
}
