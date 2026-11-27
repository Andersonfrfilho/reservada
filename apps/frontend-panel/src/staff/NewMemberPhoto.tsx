// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { FilePicker } from '@/ui/FilePicker';
import { Icon } from '@/ui/Icon';
import { PhotoEditorDialog, resultToFile } from '@/ui/PhotoEditorDialog';
import { UserPhoto } from '@/ui/UserPhoto';

const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';
const AVATAR_SIDE_PIXELS = 512;

type NewMemberPhotoProps = { readonly onChange: (file: File | undefined) => void };

// The person does not exist yet: the cropped photo stays in the browser and the page uploads it right after the create.
export function NewMemberPhoto({ onChange }: NewMemberPhotoProps): ReactNode {
  const [originalUrl, setOriginalUrl] = useState<string>();
  const [croppedUrl, setCroppedUrl] = useState<string>();
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => () => { if (originalUrl) URL.revokeObjectURL(originalUrl); }, [originalUrl]);
  useEffect(() => () => { if (croppedUrl) URL.revokeObjectURL(croppedUrl); }, [croppedUrl]);

  function handlePick(file: File): void {
    setOriginalUrl(URL.createObjectURL(file));
    setIsEditing(true);
  }

  function handleRemove(): void {
    setOriginalUrl(undefined);
    setCroppedUrl(undefined);
    onChange(undefined);
  }

  return (
    <div className="staff-photo">
      <UserPhoto name="" url={croppedUrl} className="user-avatar is-large" />
      <div className="page-actions">
        <FilePicker label={croppedUrl ? 'Trocar foto' : 'Enviar foto'} accept={PHOTO_TYPES} isDisabled={false} onPick={handlePick} />
        {croppedUrl ? <button type="button" className="btn btn-secondary btn-small" onClick={() => setIsEditing(true)}><Icon name="edit" />Editar foto</button> : null}
        {croppedUrl ? <button type="button" className="btn btn-secondary btn-small" onClick={handleRemove}><Icon name="trash" />Remover</button> : null}
      </div>
      {isEditing && originalUrl ? (
        <PhotoEditorDialog source={originalUrl} use="avatar" maxOutputSide={AVATAR_SIDE_PIXELS} isSaving={false}
          onSave={(result) => { onChange(resultToFile(result, 'avatar')); setCroppedUrl(URL.createObjectURL(result.blob)); setIsEditing(false); }}
          onClose={() => { setIsEditing(false); if (!croppedUrl) setOriginalUrl(undefined); }} />
      ) : null}
    </div>
  );
}
