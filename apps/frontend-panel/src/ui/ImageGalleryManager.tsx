// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { BatchActionBar } from './BatchActionBar';
import { useConfirm } from './ConfirmProvider';
import { GlyphIcon } from './GlyphIcon';
import { Icon } from './Icon';
import { GalleryCard, type GalleryImage } from './imageGallery/GalleryCard';
import { UploadList } from './imageGallery/UploadList';
import { UploadTile } from './imageGallery/UploadTile';
import { describeAcceptedTypes, type GalleryLimits } from './imageGallery/galleryModel';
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
};

// One area of photos: multi-file upload (button or drop on the dashed tile), per-file status, drag/keyboard reorder, batch select, move and remove.
export function ImageGalleryManager({ content, images, limits, isBusy, actions }: ImageGalleryManagerProps): ReactNode {
  const confirm = useConfirm();
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [isWorking, setIsWorking] = useState(false);
  const gridRef = useRef<HTMLUListElement>(null);
  const ids = images.map((image) => image.id);
  const uploads = useGalleryUploads({ currentCount: images.length, limits, uploadFile: actions.upload });
  const isDisabled = isBusy || isWorking || uploads.isUploading;
  const reorder = useGalleryReorder({ title: content.title, ids, isDisabled, onReorder: actions.reorder });
  const selectedList = ids.filter((id) => selectedIds.has(id));
  const isAllSelected = images.length > 0 && selectedList.length === images.length;

  useEffect(() => {
    setSelectedIds((previous) => (selectedList.length === previous.size ? previous : new Set(selectedList)));
  }, [ids.join('|')]);

  async function runBatch(action: () => Promise<void>): Promise<void> {
    setIsWorking(true);
    try {
      await action();
      setSelectedIds(new Set());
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

  function handleToggle(id: string): void {
    setSelectedIds((previous) => { const next = new Set(previous); if (!next.delete(id)) next.add(id); return next; });
  }

  return (
    <div className="gallery">
      <div className="gallery-head">
        <h3>{content.title}</h3>
        <span className="gallery-count">{images.length} de {limits.maximumImages}</span>
        {images.length === 0 ? null : (
          <label className="gallery-check gallery-check-all">
            <input type="checkbox" checked={isAllSelected} disabled={isDisabled} onChange={() => setSelectedIds(isAllSelected ? new Set() : new Set(ids))} />
            <span className="gallery-check-box" aria-hidden="true"><Icon name="check" /></span>
            <span>Selecionar todas</span>
          </label>
        )}
      </div>
      <p className="hint">{content.hint}</p>
      <BatchActionBar selectedCount={selectedList.length} onClearSelection={() => setSelectedIds(new Set())}>
        {actions.moveTo === undefined ? null : (
          <button type="button" className="btn btn-secondary btn-small" disabled={isDisabled} onClick={() => void runBatch(() => actions.moveTo?.run(selectedList) ?? Promise.resolve())}><GlyphIcon name="swap" />{actions.moveTo.label}</button>
        )}
        <button type="button" className="btn btn-danger btn-small" disabled={isDisabled} onClick={() => void handleRemoveSelected()}><Icon name="trash" />Remover</button>
      </BatchActionBar>
      <ul className="gallery-grid" ref={gridRef} data-gallery-grid="">
        {images.map((image, index) => (
          <GalleryCard key={image.id} image={image} position={index + 1} total={images.length} title={content.title}
            state={{ isSelected: selectedIds.has(image.id), isDragging: reorder.drag?.id === image.id, isDropTarget: reorder.drag !== undefined && reorder.drag.overId === image.id && reorder.drag.id !== image.id, isDisabled }}
            grip={reorder.gripHandlers(image.id)}
            actions={{ onToggleSelected: () => handleToggle(image.id), onMove: (direction) => reorder.moveBy(image.id, direction), onRemove: () => void runBatch(() => actions.remove([image.id])),
              ...(actions.onEdit === undefined ? {} : { onEdit: () => actions.onEdit?.(image) }) }} />
        ))}
        <UploadTile title={content.title} accept={limits.acceptedTypes.join(',')} remaining={limits.maximumImages - images.length} isDisabled={isDisabled} onFiles={(files) => void uploads.addFiles(files)} />
      </ul>
      <p className="gallery-rules">{describeAcceptedTypes(limits.acceptedTypes)}, até {Math.round(limits.maximumBytes / (1024 * 1024))} MB cada. Marque as fotos para mover ou remover várias de uma vez.</p>
      <UploadList rows={uploads.rows} isUploading={uploads.isUploading} onClose={uploads.clearRows} />
      <p className="visually-hidden" role="status" aria-live="polite">{reorder.announcement}</p>
    </div>
  );
}
