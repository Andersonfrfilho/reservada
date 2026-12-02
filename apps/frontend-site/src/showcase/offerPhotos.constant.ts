// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { t } from '../i18n/messages';

// Read at render time (a getter), never at import: the text follows the visitor's language.
export const PHOTO_LABEL = {
  get RESTAURANT(): string { return t('catalog.photoLabel.restaurant'); },
  get CATALOG(): string { return t('catalog.photoLabel.photo'); },
  get GALLERY(): string { return t('catalog.photoLabel.photo'); },
};
