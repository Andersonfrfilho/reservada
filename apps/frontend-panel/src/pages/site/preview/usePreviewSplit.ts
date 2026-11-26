// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { clampSplitRatio, loadSplitState, saveSplitState, type SplitState } from './previewSplit';

export type PreviewSplit = SplitState & {
  readonly toggle: () => void;
  readonly setRatio: (ratio: number) => void;
};

// "Expandir" on wide screens: form and preview side by side; the choice and the divider position survive a reload.
export function usePreviewSplit(): PreviewSplit {
  const [state, setState] = useState<SplitState>(loadSplitState);

  useEffect(() => { saveSplitState(state); }, [state]);

  return {
    ...state,
    toggle: () => setState((previous) => ({ ...previous, isSplit: !previous.isSplit })),
    setRatio: (ratio) => setState((previous) => ({ ...previous, ratio: clampSplitRatio(ratio) })),
  };
}
