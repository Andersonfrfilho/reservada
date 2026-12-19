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

export type MoveEdge = 'start' | 'end';

// Moves every selected id as one block, keeping their relative order. `targetIndex` counts positions in the list WITHOUT the selected ids
// (0 = first, length = last). Ids not present in `order` are ignored; duplicated ids count once.
export function moveSelection(params: { readonly order: readonly string[]; readonly selectedIds: readonly string[]; readonly targetIndex: number }): string[] {
  const selected = new Set(params.selectedIds);
  const group = params.order.filter((id) => selected.has(id));
  if (group.length === 0) return [...params.order];
  const remaining = params.order.filter((id) => !selected.has(id));
  const index = Math.min(Math.max(params.targetIndex, 0), remaining.length);
  return [...remaining.slice(0, index), ...group, ...remaining.slice(index)];
}

export function moveSelectionToEdge(params: { readonly order: readonly string[]; readonly selectedIds: readonly string[]; readonly edge: MoveEdge }): string[] {
  const selected = new Set(params.selectedIds);
  const count = params.order.filter((id) => !selected.has(id)).length;
  return moveSelection({ order: params.order, selectedIds: params.selectedIds, targetIndex: params.edge === 'start' ? 0 : count });
}

// Where a group dropped on `overId` lands (index in the list without the group): after the target when dragging forward, before it when dragging back,
// the same feel as a single move. Dropping on a member of the group, or on an unknown card, is `undefined` (nothing to do).
export function groupDropIndex(params: { readonly order: readonly string[]; readonly groupIds: readonly string[]; readonly anchorId: string; readonly overId: string }): number | undefined {
  const group = new Set(params.groupIds);
  const overOrder = params.order.indexOf(params.overId);
  const anchorOrder = params.order.indexOf(params.anchorId);
  if (overOrder < 0 || anchorOrder < 0 || group.has(params.overId)) return undefined;
  const overRemaining = params.order.filter((id) => !group.has(id)).indexOf(params.overId);
  return overOrder > anchorOrder ? overRemaining + 1 : overRemaining;
}

export function isSameOrder(first: readonly string[], second: readonly string[]): boolean {
  return first.length === second.length && first.every((id, index) => id === second[index]);
}

// Shift+click: every card between the last toggled one and the clicked one joins the selection (the anchor stays as it is).
export function selectRange(params: { readonly order: readonly string[]; readonly anchorId: string | undefined; readonly targetId: string; readonly current: ReadonlySet<string> }): Set<string> {
  const next = new Set(params.current);
  const from = params.anchorId === undefined ? -1 : params.order.indexOf(params.anchorId);
  const to = params.order.indexOf(params.targetId);
  if (to < 0) return next;
  const [start, end] = from < 0 ? [to, to] : [Math.min(from, to), Math.max(from, to)];
  for (const id of params.order.slice(start, end + 1)) next.add(id);
  return next;
}

export function describeGroupMove(params: { readonly count: number; readonly destination: string }): string {
  return `${params.count} ${params.count === 1 ? 'foto movida' : 'fotos movidas'} ${params.destination}.`;
}

// Moves the group one slot (-1 left, +1 right) counted among the non-members; a group already at that edge stays put.
export function stepSelection(params: { readonly order: readonly string[]; readonly selectedIds: readonly string[]; readonly direction: -1 | 1 }): string[] {
  const selected = new Set(params.selectedIds);
  const firstIndex = params.order.findIndex((id) => selected.has(id));
  if (firstIndex < 0) return [...params.order];
  const slot = params.order.slice(0, firstIndex).filter((id) => !selected.has(id)).length;
  const remainingCount = params.order.filter((id) => !selected.has(id)).length;
  const target = slot + params.direction;
  if (target < 0 || target > remainingCount) return [...params.order];
  return moveSelection({ order: params.order, selectedIds: params.selectedIds, targetIndex: target });
}

// 1-based position of the first member of the group in `order` (0 when none is present).
export function firstMemberPosition(params: { readonly order: readonly string[]; readonly selectedIds: readonly string[] }): number {
  const selected = new Set(params.selectedIds);
  return params.order.findIndex((id) => selected.has(id)) + 1;
}
