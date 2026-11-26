// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type KeyboardEvent, type PointerEvent } from 'react';

import { describeMove, moveItem } from './galleryModel';

type UseGalleryReorderParams = {
  readonly title: string;
  readonly ids: readonly string[];
  readonly isDisabled: boolean;
  readonly onReorder: (ids: readonly string[]) => Promise<void>;
};

type DragState = { readonly id: string; readonly overId: string };

const ITEM_SELECTOR = '[data-gallery-id]';

export function useGalleryReorder({ title, ids, isDisabled, onReorder }: UseGalleryReorderParams): {
  readonly drag: DragState | undefined;
  readonly announcement: string;
  readonly moveBy: (id: string, direction: -1 | 1) => void;
  readonly gripHandlers: (id: string) => {
    readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerUp: () => void;
    readonly onPointerCancel: () => void;
    readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  };
} {
  const [drag, setDrag] = useState<DragState | undefined>(undefined);
  const [announcement, setAnnouncement] = useState('');

  function reorder(params: { readonly fromIndex: number; readonly toIndex: number }): void {
    if (params.fromIndex === params.toIndex || params.toIndex < 0 || params.toIndex >= ids.length) return;
    setAnnouncement(describeMove({ title, toIndex: params.toIndex, total: ids.length }));
    // The caller already reports a failed save; the list simply stays as it was.
    onReorder(moveItem({ ids, ...params })).catch(() => undefined);
  }

  function moveBy(id: string, direction: -1 | 1): void {
    const fromIndex = ids.indexOf(id);
    reorder({ fromIndex, toIndex: fromIndex + direction });
  }

  function handlePointerMove(event: PointerEvent<HTMLElement>): void {
    if (drag === undefined) return;
    const item = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>(ITEM_SELECTOR);
    const overId = item?.dataset['galleryId'];
    const isSameGrid = item?.closest('[data-gallery-grid]') === event.currentTarget.closest('[data-gallery-grid]');
    if (overId !== undefined && isSameGrid && overId !== drag.overId) setDrag({ id: drag.id, overId });
  }

  function handlePointerUp(): void {
    if (drag === undefined) return;
    const { id, overId } = drag;
    setDrag(undefined);
    reorder({ fromIndex: ids.indexOf(id), toIndex: ids.indexOf(overId) });
  }

  function gripHandlers(id: string) {
    return {
      onPointerDown: (event: PointerEvent<HTMLElement>): void => {
        if (isDisabled || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag({ id, overId: id });
      },
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: () => setDrag(undefined),
      onKeyDown: (event: KeyboardEvent<HTMLElement>): void => {
        const direction = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : undefined;
        if (direction === undefined || isDisabled) return;
        event.preventDefault();
        moveBy(id, direction);
      },
    };
  }

  return { drag, announcement, moveBy, gripHandlers };
}
