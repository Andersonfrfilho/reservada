// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode, RefObject } from 'react';

import { useSite } from '../context/SiteContext';
import { FabPeek } from '../showcase/components/FabPeek';
import { useFabPeekSchedule } from '../showcase/hooks/useFabPeekSchedule';
import { useLauncherBox } from './useLauncherBox';

// The same peek the WhatsApp button had (the assistant's figure rising from behind the button, plus the greeting), now
// over the chat button: on hover/focus on a computer, once by itself on touch. Hidden while the chat is open.
export function ChatPeek({ hostRef }: { readonly hostRef: RefObject<HTMLElement | null> }): ReactNode {
  const state = useSite();
  const site = state.status === 'ready' ? state.site : undefined;
  const isPeekEnabled = site?.assistant?.isFabPeekEnabled ?? true;
  const figureUrl = isPeekEnabled ? (site?.brand.assistantFigureUrl ?? undefined) : undefined;
  const box = useLauncherBox(hostRef);
  const isAutoPeeking = useFabPeekSchedule({ hasFigure: figureUrl !== undefined && box !== undefined, isEnabled: isPeekEnabled });
  if (figureUrl === undefined || box === undefined || box.isOpen) return null;
  const isOut = box.isActive || isAutoPeeking;
  return (
    <div
      className="chat-peek"
      aria-hidden="true"
      data-peek={isOut ? 'auto' : undefined}
      style={{ right: box.right, bottom: box.bottom, width: box.width, height: box.height }}
    >
      <FabPeek figureUrl={figureUrl} assistantName={site?.assistant?.name ?? ''} />
    </div>
  );
}
