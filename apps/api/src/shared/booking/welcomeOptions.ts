// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Pure (no imports): the API, the panel and the site share this file.
export const GENDER = { FEMALE: 'female', MALE: 'male', OTHER: 'other' } as const;
export type Gender = (typeof GENDER)[keyof typeof GENDER];
export const GENDERS = [GENDER.FEMALE, GENDER.MALE, GENDER.OTHER] as const;

export const OCCASION_KIND = { BIRTHDAY: 'birthday', PROPOSAL: 'proposal', HONEYMOON: 'honeymoon', CELEBRATION: 'celebration', OTHER: 'other' } as const;
export type OccasionKind = (typeof OCCASION_KIND)[keyof typeof OCCASION_KIND];
export const OCCASION_KINDS = [OCCASION_KIND.BIRTHDAY, OCCASION_KIND.PROPOSAL, OCCASION_KIND.HONEYMOON, OCCASION_KIND.CELEBRATION, OCCASION_KIND.OTHER] as const;

export const OCCASION_LABEL: Readonly<Record<OccasionKind, string>> = {
  birthday: 'Aniversário', proposal: 'Pedido de casamento', honeymoon: 'Lua de mel / casamento', celebration: 'Comemoração', other: 'Outro',
};

export const MAXIMUM_OCCASION_NOTE = 120;
export const MAXIMUM_LOVES_NOTE = 200;


export const GENDER_LABEL: Readonly<Record<Gender, string>> = { female: 'Feminino', male: 'Masculino', other: 'Outro' };

// Shown next to every gender field: the only thing the data is used for.
export const WELCOME_PURPOSE = 'Opcional — usamos para preparar surpresas e ofertas personalizadas';

// Kinds whose note ("whose is it") is never asked: the occasion itself says it all.
export const OCCASION_KINDS_WITHOUT_NOTE: readonly OccasionKind[] = [OCCASION_KIND.HONEYMOON, OCCASION_KIND.PROPOSAL];
