// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export type GalleryLimits = {
  readonly maximumImages: number;
  readonly maximumBytes: number;
  readonly acceptedTypes: readonly string[];
};

export type RejectedFile = { readonly name: string; readonly reason: string };
export type UploadPlan = { readonly accepted: readonly File[]; readonly rejected: readonly RejectedFile[] };

const BYTES_PER_MEGABYTE = 1024 * 1024;

const TYPE_LABELS: Readonly<Record<string, string>> = { 'image/png': 'PNG', 'image/webp': 'WebP', 'image/jpeg': 'JPEG' };

export function describeAcceptedTypes(acceptedTypes: readonly string[]): string {
  const labels = acceptedTypes.map((type) => TYPE_LABELS[type] ?? type);
  const last = labels.at(-1);
  return labels.length < 2 || last === undefined ? labels.join('') : `${labels.slice(0, -1).join(', ')} ou ${last}`;
}

export function checkImageFile(params: { readonly file: File; readonly limits: GalleryLimits }): string | undefined {
  if (!params.limits.acceptedTypes.includes(params.file.type)) return `Use ${describeAcceptedTypes(params.limits.acceptedTypes)}.`;
  if (params.file.size > params.limits.maximumBytes) return `Passa de ${Math.round(params.limits.maximumBytes / BYTES_PER_MEGABYTE)} MB.`;
  if (params.file.size === 0) return 'O arquivo está vazio.';
  return undefined;
}

// Same limits as the API (type, size, photos per area): what would be refused there is refused here, file by file.
export function planUploads(params: { readonly files: readonly File[]; readonly currentCount: number; readonly limits: GalleryLimits }): UploadPlan {
  const accepted: File[] = [];
  const rejected: RejectedFile[] = [];
  for (const file of params.files) {
    const problem = checkImageFile({ file, limits: params.limits });
    if (problem !== undefined) rejected.push({ name: file.name, reason: problem });
    else if (params.currentCount + accepted.length >= params.limits.maximumImages) rejected.push({ name: file.name, reason: `Limite de ${params.limits.maximumImages} fotos nesta área.` });
    else accepted.push(file);
  }
  return { accepted, rejected };
}

export function moveItem(params: { readonly ids: readonly string[]; readonly fromIndex: number; readonly toIndex: number }): string[] {
  const next = [...params.ids];
  const [moved] = next.splice(params.fromIndex, 1);
  if (moved === undefined) return [...params.ids];
  next.splice(Math.min(Math.max(params.toIndex, 0), next.length), 0, moved);
  return next;
}

export function describeMove(params: { readonly title: string; readonly toIndex: number; readonly total: number }): string {
  return `${params.title}: foto movida para a posição ${params.toIndex + 1} de ${params.total}.`;
}
