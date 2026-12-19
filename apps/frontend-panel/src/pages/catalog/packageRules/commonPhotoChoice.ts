// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export type CommonPhotoChoice = { readonly includes: boolean; readonly ids: readonly string[] | undefined };
export type CommonPhotoMode = 'all' | 'pick' | 'none';

// Off = none; on without a list = every common photo; on with a list = just those.
export function modeOf(choice: CommonPhotoChoice): CommonPhotoMode {
  if (!choice.includes) return 'none';
  return choice.ids === undefined ? 'all' : 'pick';
}

// Switching to "pick" starts with every photo marked, so nothing disappears from the page until the owner unmarks it.
export function choiceFor(params: { readonly mode: CommonPhotoMode; readonly photoIds: readonly string[] }): CommonPhotoChoice {
  if (params.mode === 'none') return { includes: false, ids: undefined };
  if (params.mode === 'all') return { includes: true, ids: undefined };
  return { includes: true, ids: [...params.photoIds] };
}

// Keeps library order and drops ids of photos that no longer exist.
export function toggleChoice(params: { readonly photoIds: readonly string[]; readonly selected: readonly string[]; readonly toggled: readonly string[]; readonly isOn: boolean }): string[] {
  const next = new Set(params.selected);
  for (const id of params.toggled) {
    if (params.isOn) next.add(id);
    else next.delete(id);
  }
  return params.photoIds.filter((id) => next.has(id));
}

type ContentWithCommon = { readonly includesCommonPhotos: boolean; readonly commonPhotoIds?: readonly string[] | undefined };

// Writes the choice into the package content, leaving the list out (not undefined) when it means "all" or "none".
export function withCommonChoice<TContent extends ContentWithCommon>(content: TContent, choice: CommonPhotoChoice): TContent {
  const { commonPhotoIds: _previous, ...rest } = content;
  return { ...rest, includesCommonPhotos: choice.includes, ...(choice.ids === undefined ? {} : { commonPhotoIds: choice.ids }) } as TContent;
}
