// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';

import { GlyphIcon } from '../GlyphIcon';
import { Icon } from '../Icon';
import { Tooltip } from '../Tooltip';

export type GalleryImage = {
  readonly id: string;
  readonly url: string;
  readonly alt: string;
  readonly objectPosition?: string;
  readonly isEdited?: boolean;
  // One short line under the photo (e.g. where it is used).
  readonly caption?: string;
};

type GalleryCardProps = {
  readonly image: GalleryImage;
  readonly position: number;
  readonly total: number;
  readonly title: string;
  // Photos before this page: keeps screen-reader labels unique when the grid shows one page of a longer list.
  readonly labelOffset?: number;
  readonly state: { readonly isSelected: boolean; readonly isDragging: boolean; readonly isDropTarget: boolean; readonly dropEdge?: 'before' | 'after'; readonly isGroupDragged: boolean; readonly groupBadge?: number; readonly isDisabled: boolean };
  readonly grip: {
    readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerUp: () => void;
    readonly onPointerCancel: () => void;
    readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  };
  readonly actions: {
    readonly onToggleSelected: (isRange: boolean) => void;
    readonly onMove: (direction: -1 | 1) => void;
    readonly onRemove: () => void;
    readonly onEdit?: () => void;
  };
};

export function GalleryCard({ image, position, total, title, labelOffset = 0, state, grip, actions }: GalleryCardProps): ReactNode {
  const label = `${title}, foto ${position + labelOffset}`;
  const className = ['gallery-card', state.isSelected ? 'is-selected' : '', state.isDragging ? 'is-dragging' : '', state.isGroupDragged ? 'is-group-dragged' : '', state.isDropTarget && state.dropEdge !== undefined ? `is-drop-${state.dropEdge}` : '', state.isDropTarget ? 'is-drop-target' : ''].filter(Boolean).join(' ');
  const thumbnail = (
    <img src={image.url} alt={image.alt} draggable={false} className={image.objectPosition === undefined ? undefined : 'has-focal-point'}
      {...(image.objectPosition === undefined ? {} : { style: { objectPosition: image.objectPosition } })} />
  );
  return (
    <li className={className} data-gallery-id={image.id}>
      <div className="gallery-thumb">
        {actions.onEdit === undefined ? thumbnail : (
          <button type="button" className="gallery-thumb-button" disabled={state.isDisabled} aria-label={`Editar foto: ${label}`} onClick={actions.onEdit}>{thumbnail}</button>
        )}
        <label className="gallery-check">
          <input type="checkbox" checked={state.isSelected} disabled={state.isDisabled} onChange={(event) => actions.onToggleSelected((event.nativeEvent as MouseEvent).shiftKey === true)} aria-label={`Selecionar ${label}`} />
          <span className="gallery-check-box" aria-hidden="true"><Icon name="check" /></span>
        </label>
        <Tooltip text="Arrastar para mudar a ordem">
          <button type="button" className="gallery-grip" disabled={state.isDisabled} aria-label={`Arrastar ${label} (ou use as setas do teclado)`} {...grip}><GlyphIcon name="grip" /></button>
        </Tooltip>
        {state.groupBadge === undefined ? null : <span className="gallery-group-badge" aria-hidden="true">+{state.groupBadge}</span>}
        <span className="gallery-position" aria-hidden="true">{position}</span>
        {image.isEdited === true ? <span className="gallery-edited"><Icon name="check" />Editada</span> : null}
      </div>
      {image.caption === undefined ? null : <p className="gallery-caption">{image.caption}</p>}
      <div className="gallery-actions">
        <Tooltip text="Mover para antes"><button type="button" className="icon-btn gallery-action" disabled={state.isDisabled || position === 1} aria-label={`Mover ${label} para antes`} onClick={() => actions.onMove(-1)}><Icon name="chevron-left" /></button></Tooltip>
        <Tooltip text="Mover para depois"><button type="button" className="icon-btn gallery-action" disabled={state.isDisabled || position === total} aria-label={`Mover ${label} para depois`} onClick={() => actions.onMove(1)}><Icon name="chevron-right" /></button></Tooltip>
        {actions.onEdit === undefined ? null : <Tooltip text="Editar foto"><button type="button" className="icon-btn gallery-action" disabled={state.isDisabled} aria-label={`Editar ${label}`} onClick={actions.onEdit}><Icon name="edit" /></button></Tooltip>}
        <Tooltip text="Remover foto"><button type="button" className="icon-btn gallery-action is-danger" disabled={state.isDisabled} aria-label={`Remover ${label}`} onClick={actions.onRemove}><Icon name="trash" /></button></Tooltip>
      </div>
    </li>
  );
}
