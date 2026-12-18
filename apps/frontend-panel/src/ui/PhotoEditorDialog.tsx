// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useMemo, type ReactNode } from 'react';
import { ImageEditor, buildDefaultPresets, imageEditorLabelsPtBr, type ImageEditMetadata, type ImageEditResult, type OutputMimeType } from '@adatechnology/image-editor-ui';

import { Modal } from './Modal';

import '@adatechnology/image-editor-ui/styles.css';
import './photoEditor.css';

const MAXIMUM_UPLOAD_BYTES = 2 * 1024 * 1024;

// Cut shapes per use: the cover and the gallery open on their site shape; brand and avatar are square or free.
export const PHOTO_USE = {
  hero: { presetIds: ['cover', 'gallery', 'square', 'free'], initialPresetId: 'cover' },
  gallery: { presetIds: ['gallery', 'cover', 'square', 'free'], initialPresetId: 'gallery' },
  restaurant: { presetIds: ['gallery', 'cover', 'square', 'free'], initialPresetId: 'gallery' },
  common: { presetIds: ['gallery', 'cover', 'square', 'free'], initialPresetId: 'gallery' },
  brand: { presetIds: ['square', 'free'], initialPresetId: 'free' },
  avatar: { presetIds: ['square'], initialPresetId: 'square' },
} as const;
export type PhotoUse = keyof typeof PHOTO_USE;

type PhotoEditorDialogProps = {
  readonly source: string;
  readonly use: PhotoUse;
  readonly initialEdit?: ImageEditMetadata | undefined;
  readonly outputType?: OutputMimeType | undefined;
  readonly maxOutputSide?: number | undefined;
  readonly isSaving: boolean;
  readonly onSave: (result: ImageEditResult) => void;
  readonly onClose: () => void;
  readonly onRevertToOriginal?: (() => void) | undefined;
};

export function PhotoEditorDialog({ source, use, initialEdit, outputType, maxOutputSide = 2000, isSaving, onSave, onClose, onRevertToOriginal }: PhotoEditorDialogProps): ReactNode {
  const { presetIds, initialPresetId } = PHOTO_USE[use];
  const presets = useMemo(() => buildDefaultPresets(imageEditorLabelsPtBr).filter((preset) => (presetIds as readonly string[]).includes(preset.id))
    .sort((left, right) => (presetIds as readonly string[]).indexOf(left.id) - (presetIds as readonly string[]).indexOf(right.id)), [presetIds]);
  return (
    <Modal title={imageEditorLabelsPtBr.title} onClose={onClose} isWide>
      <ImageEditor
        source={source} presets={presets} initialPresetId={initialPresetId} initialEdit={initialEdit} outputType={outputType}
        maxOutputSide={maxOutputSide} maxOutputBytes={MAXIMUM_UPLOAD_BYTES - 1024} isSaving={isSaving} onSave={onSave} onCancel={onClose} onRevertToOriginal={onRevertToOriginal}
      />
    </Modal>
  );
}

export function resultToFile(result: ImageEditResult, baseName: string): File {
  const extension = result.blob.type === 'image/png' ? 'png' : result.blob.type === 'image/webp' ? 'webp' : 'jpg';
  return new File([result.blob], `${baseName}.${extension}`, { type: result.blob.type });
}
