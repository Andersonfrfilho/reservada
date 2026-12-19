// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type KeyboardEvent, type PointerEvent } from 'react';

import { describeGroupMove, describeMove, groupDropIndex, isSameOrder, firstMemberPosition, moveItem, moveSelection, moveSelectionToEdge, stepSelection, type MoveEdge } from './galleryModel';

type UseGalleryReorderParams = {
  readonly title: string;
  readonly ids: readonly string[];
  // Selected ids in list order: dragging one of them (with 2+ selected) drags the whole group.
  readonly selectedIds: readonly string[];
  readonly isDisabled: boolean;
  readonly onReorder: (ids: readonly string[]) => Promise<void>;
};

type DragState = { readonly id: string; readonly overId: string | undefined; readonly groupIds: readonly string[] | undefined };

const ITEM_SELECTOR = '[data-gallery-id]';

export function useGalleryReorder({ title, ids, selectedIds, isDisabled, onReorder }: UseGalleryReorderParams): {
  readonly drag: DragState | undefined;
  readonly announcement: string;
  readonly moveBy: (id: string, direction: -1 | 1) => void;
  readonly moveSelectedToEdge: (edge: MoveEdge) => void;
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

  function saveGroup(params: { readonly next: readonly string[]; readonly groupIds: readonly string[]; readonly destination?: string }): void {
    if (isSameOrder(ids, params.next)) return;
    const position = firstMemberPosition({ order: params.next, selectedIds: params.groupIds });
    const destination = params.destination ?? `para a posição ${position}`;
    setAnnouncement(`${title}: ${describeGroupMove({ count: params.groupIds.length, destination })}`);
    onReorder(params.next).catch(() => undefined);
  }

  function moveSelectedToEdge(edge: MoveEdge): void {
    if (isDisabled) return;
    saveGroup({ next: moveSelectionToEdge({ order: ids, selectedIds, edge }), groupIds: selectedIds, destination: edge === 'start' ? 'para o início' : 'para o fim' });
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
    const nextOverId = item !== undefined && isSameGrid ? overId : undefined;
    if (nextOverId !== drag.overId) setDrag({ ...drag, overId: nextOverId });
  }

  function handlePointerUp(): void {
    if (drag === undefined) return;
    const { id, overId, groupIds } = drag;
    setDrag(undefined);
    // Released outside the grid: nothing to reorder.
    if (overId === undefined) return;
    if (groupIds !== undefined) {
      const targetIndex = groupDropIndex({ order: ids, groupIds, anchorId: id, overId });
      if (targetIndex !== undefined) saveGroup({ next: moveSelection({ order: ids, selectedIds: groupIds, targetIndex }), groupIds });
      return;
    }
    reorder({ fromIndex: ids.indexOf(id), toIndex: ids.indexOf(overId) });
  }

  function gripHandlers(id: string) {
    return {
      onPointerDown: (event: PointerEvent<HTMLElement>): void => {
        if (isDisabled || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag({ id, overId: id, groupIds: selectedIds.length > 1 && selectedIds.includes(id) ? selectedIds : undefined });
      },
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: () => setDrag(undefined),
      onKeyDown: (event: KeyboardEvent<HTMLElement>): void => {
        const direction = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : undefined;
        if (direction === undefined || isDisabled) return;
        event.preventDefault();
        if (selectedIds.length > 1 && selectedIds.includes(id)) saveGroup({ next: stepSelection({ order: ids, selectedIds, direction }), groupIds: selectedIds });
        else moveBy(id, direction);
      },
    };
  }

  return { drag, announcement, moveBy, moveSelectedToEdge, gripHandlers };
}
