// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useSitePresentation } from '../context/SiteContext';
import { t } from '../i18n/messages';

// The name the company gave the news section; empty keeps the product word in the visitor's language.
export function useNewsLabel(): string {
  const { title } = useSitePresentation().news;
  return title === '' ? t('showcase.nav.news') : title;
}

// False hides the news link everywhere (the page itself stays, with a friendly empty state).
export function useHasNews(): boolean {
  return useSitePresentation().news.hasPosts;
}
