// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, useState } from 'react';

import { errorMessage } from '@/api/http';

import { planUploads, type GalleryLimits } from './galleryModel';

export type UploadStatus = 'waiting' | 'sending' | 'done' | 'error';
export type UploadRow = { readonly key: number; readonly name: string; readonly status: UploadStatus; readonly message?: string };

type UseGalleryUploadsParams = {
  readonly currentCount: number;
  readonly limits: GalleryLimits;
  readonly uploadFile: (file: File) => Promise<void>;
};

export function useGalleryUploads({ currentCount, limits, uploadFile }: UseGalleryUploadsParams): {
  readonly rows: readonly UploadRow[];
  readonly isUploading: boolean;
  readonly addFiles: (files: readonly File[]) => Promise<void>;
  readonly clearRows: () => void;
} {
  const [rows, setRows] = useState<readonly UploadRow[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const counterRef = useRef(0);
  const countRef = useRef(currentCount);
  countRef.current = currentCount;

  function patchRow(key: number, patch: Partial<UploadRow>): void {
    setRows((previous) => previous.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  async function sendOne(params: { readonly key: number; readonly file: File }): Promise<void> {
    patchRow(params.key, { status: 'sending' });
    try {
      await uploadFile(params.file);
      patchRow(params.key, { status: 'done' });
      countRef.current += 1;
    } catch (caught) {
      patchRow(params.key, { status: 'error', message: errorMessage(caught) });
    }
  }

  async function addFiles(files: readonly File[]): Promise<void> {
    if (isUploading || files.length === 0) return;
    const plan = planUploads({ files, currentCount: countRef.current, limits });
    const queued = plan.accepted.map((file) => ({ key: ++counterRef.current, file }));
    const refused = plan.rejected.map((entry): UploadRow => ({ key: ++counterRef.current, name: entry.name, status: 'error', message: entry.reason }));
    setRows([...queued.map(({ key, file }): UploadRow => ({ key, name: file.name, status: 'waiting' })), ...refused]);
    setIsUploading(true);
    // One at a time: the server serializes changes to the area, and the order of the batch is the order of the photos.
    await queued.reduce((chain, item) => chain.then(() => sendOne(item)), Promise.resolve());
    setIsUploading(false);
  }

  return { rows, isUploading, addFiles, clearRows: () => setRows([]) };
}
