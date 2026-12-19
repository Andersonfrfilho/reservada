// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { BatchActionBar } from './BatchActionBar';
import { useConfirm } from './ConfirmProvider';
import { GlyphIcon } from './GlyphIcon';
import { Icon } from './Icon';
import { GalleryCard, type GalleryImage } from './imageGallery/GalleryCard';
import { UploadList } from './imageGallery/UploadList';
import { UploadTile } from './imageGallery/UploadTile';
import { describeAcceptedTypes, selectRange, type GalleryLimits } from './imageGallery/galleryModel';
import { useGalleryReorder } from './imageGallery/useGalleryReorder';
import { useGalleryUploads } from './imageGallery/useGalleryUploads';

import './imageGallery.css';

export type { GalleryImage } from './imageGallery/GalleryCard';

export type ImageGalleryActions = {
  readonly upload: (file: File) => Promise<void>;
  readonly reorder: (ids: readonly string[]) => Promise<void>;
  readonly remove: (ids: readonly string[]) => Promise<void>;
  // Moves the selection to another area (e.g. opening <-> gallery); omit when there is none.
  readonly moveTo?: { readonly label: string; readonly run: (ids: readonly string[]) => Promise<void> };
  // Hook point for an image editor: called with the photo whose "Editar" button was pressed; omit to hide the button.
  readonly onEdit?: (image: GalleryImage) => void;
};

type ImageGalleryManagerProps = {
  readonly content: { readonly title: string; readonly hint: string };
  readonly images: readonly GalleryImage[];
  readonly limits: GalleryLimits;
  readonly isBusy: boolean;
  readonly actions: ImageGalleryActions;
  // When `images` is one page of a longer list, the size of the whole list (count and upload room use it).
  readonly totalCount?: number;
  // Photos on earlier pages (labels only).
  readonly positionOffset?: number;
};

// One area of photos: multi-file upload (button or drop on the dashed tile), per-file status, drag/keyboard reorder, batch select, move and remove.
export function ImageGalleryManager({ content, images, limits, isBusy, actions, totalCount = images.length, positionOffset = 0 }: ImageGalleryManagerProps): ReactNode {
  const confirm = useConfirm();
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [isWorking, setIsWorking] = useState(false);
  const gridRef = useRef<HTMLUListElement>(null);
  const ids = images.map((image) => image.id);
  const uploads = useGalleryUploads({ currentCount: totalCount, limits, uploadFile: actions.upload });
  const isDisabled = isBusy || isWorking || uploads.isUploading;
  const selectedList = ids.filter((id) => selectedIds.has(id));
  const reorder = useGalleryReorder({ title: content.title, ids, selectedIds: selectedList, isDisabled, onReorder: handleReorder });
  const anchorRef = useRef<string | undefined>(undefined);
  const selectAllRef = useRef<HTMLInputElement>(null);
  const refocusRef = useRef<HTMLElement | undefined>(undefined);
  const [focusTick, setFocusTick] = useState(0);
  const scope = totalCount > images.length ? ' da página' : '';
  const isAllSelected = images.length > 0 && selectedList.length === images.length;

  // A disabled button drops the focus: once the save ends, the key the owner was using gets it back (or the card's grip when that button stays disabled).
  useEffect(() => {
    const target = refocusRef.current;
    if (isWorking || target === undefined) return;
    refocusRef.current = undefined;
    const fallback = target.closest('li')?.querySelector<HTMLElement>('.gallery-grip') ?? selectAllRef.current ?? gridRef.current;
    (target.isConnected && !target.matches(':disabled') ? target : fallback)?.focus();
  }, [isWorking]);

  useEffect(() => {
    if (focusTick > 0) (selectAllRef.current ?? gridRef.current)?.focus();
  }, [focusTick]);

  useEffect(() => {
    setSelectedIds((previous) => (selectedList.length === previous.size ? previous : new Set(selectedList)));
  }, [ids.join('|')]);

  // A save in flight disables every action (also the bulk ones) so a double click cannot send two orders.
  async function handleReorder(order: readonly string[]): Promise<void> {
    refocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    setIsWorking(true);
    try {
      await actions.reorder(order);
    } finally {
      setIsWorking(false);
    }
  }

  function clearSelection(): void {
    anchorRef.current = undefined;
    setSelectedIds(new Set());
  }

  async function runBatch(action: () => Promise<void>): Promise<void> {
    setIsWorking(true);
    try {
      await action();
      clearSelection();
      // The bar disappears with the selection: hand the focus back to a control that stays.
      setFocusTick((tick) => tick + 1);
    } catch {
      // The caller already reported the failure; the selection stays so the action can be retried.
    } finally {
      setIsWorking(false);
    }
  }

  async function handleRemoveSelected(): Promise<void> {
    const isConfirmed = await confirm({
      title: 'Remover fotos', confirmLabel: 'Remover',
      message: selectedList.length === 1 ? 'Remover a foto marcada? Ela some do site e não dá para desfazer.' : `Remover as ${selectedList.length} fotos marcadas? Elas somem do site e não dá para desfazer.`,
    });
    if (isConfirmed) await runBatch(() => actions.remove(selectedList));
  }

  function handleToggle(params: { readonly id: string; readonly isRange: boolean }): void {
    const anchorId = anchorRef.current;
    anchorRef.current = params.id;
    setSelectedIds((previous) => {
      if (params.isRange && anchorId !== undefined) return selectRange({ order: ids, anchorId, targetId: params.id, current: previous });
      const next = new Set(previous);
      if (!next.delete(params.id)) next.add(params.id);
      return next;
    });
  }

  return (
    <div className="gallery">
      <div className="gallery-head">
        <h3>{content.title}</h3>
        <span className="gallery-count">{totalCount} de {limits.maximumImages}</span>
        {images.length === 0 ? null : (
          <label className="gallery-check gallery-check-all">
            <input ref={selectAllRef} type="checkbox" checked={isAllSelected} disabled={isDisabled} onChange={() => { anchorRef.current = undefined; setSelectedIds(isAllSelected ? new Set() : new Set(ids)); }} />
            <span className="gallery-check-box" aria-hidden="true"><Icon name="check" /></span>
            <span>Selecionar todas</span>
          </label>
        )}
      </div>
      <p className="hint">{content.hint}</p>
      <BatchActionBar selectedCount={selectedList.length} onClearSelection={clearSelection} nouns={{ one: 'selecionada', many: 'selecionadas' }}>
        <button type="button" className="btn btn-secondary btn-small" disabled={isDisabled} onClick={() => reorder.moveSelectedToEdge('start')}><Icon name="chevron-left" />Mover para o início{scope}</button>
        <button type="button" className="btn btn-secondary btn-small" disabled={isDisabled} onClick={() => reorder.moveSelectedToEdge('end')}><Icon name="chevron-right" />Mover para o fim{scope}</button>
        {actions.moveTo === undefined ? null : (
          <button type="button" className="btn btn-secondary btn-small" disabled={isDisabled} onClick={() => void runBatch(() => actions.moveTo?.run(selectedList) ?? Promise.resolve())}><GlyphIcon name="swap" />{actions.moveTo.label}</button>
        )}
        <button type="button" className="btn btn-danger btn-small" disabled={isDisabled} onClick={() => void handleRemoveSelected()}><Icon name="trash" />Remover</button>
      </BatchActionBar>
      <ul className="gallery-grid" ref={gridRef} tabIndex={-1} data-gallery-grid="">
        {images.map((image, index) => (
          <GalleryCard key={image.id} image={image} position={index + 1} total={images.length} title={content.title} labelOffset={positionOffset}
            state={{ isSelected: selectedIds.has(image.id), isDragging: reorder.drag?.id === image.id, isDropTarget: reorder.drag !== undefined && reorder.drag.overId === image.id && reorder.drag.id !== image.id && reorder.drag.groupIds?.includes(image.id) !== true, dropEdge: reorder.drag?.overId !== undefined && ids.indexOf(reorder.drag.overId) > ids.indexOf(reorder.drag.id) ? 'after' : 'before', isGroupDragged: reorder.drag?.groupIds?.includes(image.id) === true && reorder.drag.id !== image.id, isDisabled,
              ...(reorder.drag?.id === image.id && reorder.drag.groupIds !== undefined ? { groupBadge: reorder.drag.groupIds.length - 1 } : {}) }}
            grip={reorder.gripHandlers(image.id)}
            actions={{ onToggleSelected: (isRange) => handleToggle({ id: image.id, isRange }), onMove: (direction) => reorder.moveBy(image.id, direction), onRemove: () => void runBatch(() => actions.remove([image.id])),
              ...(actions.onEdit === undefined ? {} : { onEdit: () => actions.onEdit?.(image) }) }} />
        ))}
        <UploadTile title={content.title} accept={limits.acceptedTypes.join(',')} remaining={limits.maximumImages - totalCount} isDisabled={isDisabled} onFiles={(files) => void uploads.addFiles(files)} />
      </ul>
      <p className="gallery-rules">{describeAcceptedTypes(limits.acceptedTypes)}, até {Math.round(limits.maximumBytes / (1024 * 1024))} MB cada.{images.length === 0 ? '' : ' Marque as fotos (Shift marca um intervalo) e arraste uma delas para mover o grupo, ou use os botões da barra.'}</p>
      <UploadList rows={uploads.rows} isUploading={uploads.isUploading} onClose={uploads.clearRows} />
      <p className="visually-hidden" role="status" aria-live="polite">{reorder.announcement}</p>
    </div>
  );
}
