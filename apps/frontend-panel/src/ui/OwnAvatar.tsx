// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';
import type { ImageEditResult } from '@adatechnology/image-editor-ui';
import { AvatarPicker } from '@adatechnology/user-ui';

import { request } from '@/api/http';
import { onAvatarChanged } from '@/api/avatarEvents';
import { removeStaffAvatar, uploadStaffAvatar } from '@/api/staffAvatarApi';
import type { StaffUser } from '@/api/types';

import { FilePicker } from './FilePicker';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { PhotoEditorDialog, resultToFile } from './PhotoEditorDialog';
import { useToast } from './Toast';
import { UserPhoto } from './UserPhoto';

const AVATAR_SIDE_PIXELS = 512;
const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';

// The topbar avatar is the self-service entry: it opens the person's own photo (preview, square crop, replace).
export function OwnAvatar({ name }: { readonly name: string }): ReactNode {
  const toast = useToast();
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [pendingFile, setPendingFile] = useState<File>();
  const [isSaving, setIsSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    const reload = (): void => { request<Pick<StaffUser, 'avatarUrl'>>('/me').then((me) => setPhotoUrl(me.avatarUrl)).catch(() => undefined); };
    reload();
    return onAvatarChanged(reload);
  }, []);

  async function handleRemove(): Promise<void> {
    setIsSaving(true);
    try {
      await removeStaffAvatar();
      toast.success('Foto removida');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível remover a foto');
    } finally {
      setIsSaving(false);
    }
  }

  function handleClose(): void {
    setIsOpen(false);
    setPendingFile(undefined);
  }

  async function handleConfirm(file: File): Promise<void> {
    setIsSaving(true);
    try {
      const saved = await uploadStaffAvatar({ file });
      setPhotoUrl(saved.avatarUrl);
      setPendingFile(undefined);
      toast.success('Foto atualizada');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível trocar a foto');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleSaveEdit(result: ImageEditResult): Promise<void> {
    await handleConfirm(resultToFile(result, 'avatar'));
    setIsEditing(false);
  }

  return (
    <>
      <button type="button" className="user-avatar-button" onClick={() => setIsOpen(true)} aria-label="Minha foto" title="Minha foto">
        <UserPhoto name={name} url={photoUrl} />
      </button>
      {isOpen ? (
        <Modal title="Minha foto" onClose={handleClose}>
          <div className="own-photo">
            {pendingFile ? (
              <div className="sdk-panel own-photo-review">
                <AvatarPicker file={pendingFile} busy={isSaving} squareSize={AVATAR_SIDE_PIXELS} onCancel={() => setPendingFile(undefined)} onConfirm={(file) => void handleConfirm(file)} />
              </div>
            ) : (
              <>
                {photoUrl ? (
                  <button type="button" className="photo-thumb own-photo-thumb" aria-label="Editar foto" onClick={() => setIsEditing(true)}>
                    <UserPhoto name={name} url={photoUrl} className="user-avatar is-large" />
                    <span className="photo-thumb-badge"><Icon name="edit" />Editar</span>
                  </button>
                ) : <UserPhoto name={name} url={photoUrl} className="user-avatar is-large" />}
                <p className="own-photo-hint">Aparece no topo do painel e na lista de usuários. A foto é cortada em quadrado.</p>
                <div className="page-actions">
                  <FilePicker label={photoUrl ? 'Trocar foto' : 'Escolher foto'} accept={PHOTO_TYPES} isDisabled={isSaving} onPick={setPendingFile} />
                  {photoUrl ? <button type="button" className="btn btn-secondary btn-small" disabled={isSaving} onClick={() => void handleRemove()}><Icon name="trash" />Remover foto</button> : null}
                </div>
              </>
            )}
          </div>
        </Modal>
      ) : null}
      {isEditing && photoUrl ? (
        <PhotoEditorDialog source={photoUrl} use="avatar" maxOutputSide={AVATAR_SIDE_PIXELS} isSaving={isSaving} onSave={(result) => void handleSaveEdit(result)} onClose={() => setIsEditing(false)} />
      ) : null}
    </>
  );
}
