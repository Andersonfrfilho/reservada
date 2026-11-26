// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, type ReactNode } from 'react';

import { Icon } from '@/ui/Icon';

type FilePickerProps = {
  readonly label: string;
  readonly accept: string;
  readonly isDisabled: boolean;
  readonly onPick: (file: File) => void;
  readonly ariaLabel?: string;
};

// The native file input stays hidden; a panel pill button opens it.
export function FilePicker({ label, accept, isDisabled, onPick, ariaLabel }: FilePickerProps): ReactNode {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="btn btn-secondary btn-small" disabled={isDisabled} onClick={() => inputRef.current?.click()}>
        <Icon name="plus" />{label}
      </button>
      <input ref={inputRef} type="file" accept={accept} hidden tabIndex={-1} aria-label={ariaLabel ?? label}
        onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onPick(file); }} />
    </>
  );
}
