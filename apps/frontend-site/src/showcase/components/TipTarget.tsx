// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useId, type ReactNode } from 'react';

type TipTargetProps = { readonly tip: string; readonly className: string; readonly children: ReactNode };

// A non-interactive element with a long hint: reachable by keyboard, and the hint is also its accessible description (not only the hover/focus popup), without nesting a button.
export function TipTarget({ tip, className, children }: TipTargetProps): ReactNode {
  const descriptionId = useId();
  return (
    <>
      <span className={className} tabIndex={0} data-tip={tip} aria-describedby={descriptionId}>{children}</span>
      <span id={descriptionId} hidden>{tip}</span>
    </>
  );
}
