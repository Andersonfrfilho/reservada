// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect } from 'react';

import { LOCALE_NATIVE_NAMES, LOCALE_SHORT_CODES } from '../../../api/src/shared/i18n/siteLocales';

const LINK_ID = 'cjk-label-font';
const LABEL_TEXT = `${LOCALE_NATIVE_NAMES['zh-CN']}${LOCALE_SHORT_CODES['zh-CN']}`;
// Only the glyphs of the language names (a few KB): systems without a Chinese font would show empty boxes.
const LABEL_FONT_URL = `https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@500;600;700&display=swap&text=${encodeURIComponent(LABEL_TEXT)}`;

export function useCjkLabelFont(): void {
  useEffect(() => {
    if (document.getElementById(LINK_ID) !== null) return;
    const link = document.createElement('link');
    link.id = LINK_ID;
    link.rel = 'stylesheet';
    link.href = LABEL_FONT_URL;
    document.head.append(link);
  }, []);
}
