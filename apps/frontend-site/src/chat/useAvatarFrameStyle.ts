// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, type RefObject } from 'react';

// The SDK draws the avatar straight over the launcher gradient and only accepts http(s) or relative URLs (no data:),
// so a cut-out figure let the gradient show between hat, face and neck. The widget's shadow root is open: one adopted
// sheet puts the image in a circle with the page surface behind it (custom properties cross the shadow boundary).
const AVATAR_FRAME_CSS = `.mascot img {
  object-fit: cover;
  object-position: 50% 0;
  border-radius: 50%;
  background: var(--surface, var(--cream, #fff));
}`;

export function useAvatarFrameStyle(hostRef: RefObject<HTMLElement | null>, isActive: boolean): void {
  useEffect(() => {
    if (!isActive) return;
    let frame = 0;
    let sheet: CSSStyleSheet | undefined;
    let root: ShadowRoot | undefined;
    const attach = (): void => {
      const shadowRoot = hostRef.current?.shadowRoot;
      if (!shadowRoot) { frame = requestAnimationFrame(attach); return; }
      root = shadowRoot;
      sheet = new CSSStyleSheet();
      sheet.replaceSync(AVATAR_FRAME_CSS);
      shadowRoot.adoptedStyleSheets = [...shadowRoot.adoptedStyleSheets, sheet];
    };
    attach();
    return () => {
      cancelAnimationFrame(frame);
      if (root && sheet) root.adoptedStyleSheets = root.adoptedStyleSheets.filter((item) => item !== sheet);
    };
  }, [hostRef, isActive]);
}
