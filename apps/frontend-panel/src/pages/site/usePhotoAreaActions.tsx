// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import type { ImageEditMetadata, ImageEditResult } from '@adatechnology/image-editor-ui';

import { getPhotos, saveEditedPhoto, revertPhoto, uploadPhoto, type PhotoKind, type SitePhoto, type SitePhotos } from '@/api/photosApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { PhotoEditorDialog, resultToFile } from '@/ui/PhotoEditorDialog';
import { useToast } from '@/ui/Toast';

export const PHOTO_BYTES_LIMIT = 2 * 1024 * 1024;
export const PHOTO_ACCEPTED_TYPES = ['image/png', 'image/webp', 'image/jpeg'] as const;

type PhotoAreaActions = {
  readonly resource: ReturnType<typeof useResource<SitePhotos>>;
  readonly isBusy: boolean;
  // Runs a change, shows the result and rethrows a failure so the gallery keeps its selection or marks the file as not sent.
  readonly handleChange: (action: () => Promise<SitePhotos>, successMessage: string | undefined) => Promise<void>;
  readonly handleUpload: (params: { readonly kind: PhotoKind; readonly file: File }) => Promise<void>;
  readonly startEditing: (params: { readonly kind: PhotoKind; readonly photo: SitePhoto }) => void;
  readonly editorDialog: ReactNode;
};

// The upload, edit and revert flow shared by every screen that manages company photos (Site > Fotos and Fotos comuns).
export function usePhotoAreaActions(params: { readonly onChange?: (() => void) | undefined }): PhotoAreaActions {
  const toast = useToast();
  const resource = useResource(getPhotos, []);
  const [isBusy, setIsBusy] = useState(false);
  const [editing, setEditing] = useState<{ kind: PhotoKind; photo: SitePhoto }>();

  async function handleChange(action: () => Promise<SitePhotos>, successMessage: string | undefined): Promise<void> {
    setIsBusy(true);
    try {
      resource.setData(await action());
      params.onChange?.();
      if (successMessage !== undefined) toast.success(successMessage);
    } catch (caught) {
      toast.error(errorMessage(caught));
      throw caught;
    } finally {
      setIsBusy(false);
    }
  }

  async function handleUpload(upload: { readonly kind: PhotoKind; readonly file: File }): Promise<void> {
    resource.setData(await uploadPhoto(upload));
    params.onChange?.();
  }

  async function handleSaveEdit(result: ImageEditResult): Promise<void> {
    if (!editing) return;
    await handleChange(() => saveEditedPhoto({ kind: editing.kind, id: editing.photo.id, file: resultToFile(result, 'foto'), edit: result.metadata }), 'Nova versão da foto salva.');
    setEditing(undefined);
  }

  async function handleRevert(): Promise<void> {
    if (!editing) return;
    await handleChange(() => revertPhoto({ kind: editing.kind, id: editing.photo.id }), 'A foto voltou ao original.');
    setEditing(undefined);
  }

  const editorDialog = editing ? (
    <PhotoEditorDialog
      source={editing.photo.originalUrl} use={editing.kind} initialEdit={(editing.photo.edit as ImageEditMetadata | null) ?? undefined} isSaving={isBusy}
      onSave={(result) => void handleSaveEdit(result).catch(() => undefined)} onClose={() => setEditing(undefined)}
      {...(editing.photo.isEdited ? { onRevertToOriginal: () => void handleRevert().catch(() => undefined) } : {})}
    />
  ) : null;

  return { resource, isBusy, handleChange, handleUpload, startEditing: setEditing, editorDialog };
}
