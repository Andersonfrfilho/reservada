// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';

type TagInputProps = { label: string; hint?: string; tags: string[]; onChange: (tags: string[]) => void };

export function TagInput({ label, hint, tags, onChange }: TagInputProps): ReactNode {
  const id = useId();
  const [draft, setDraft] = useState('');

  function commit(): void {
    const value = draft.trim().toLowerCase();
    setDraft('');
    if (value && !tags.includes(value)) onChange([...tags, value]);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      commit();
    } else if (event.key === 'Backspace' && !draft && tags.length > 0) {
      onChange(tags.slice(0, -1));
    }
  }

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="tag-input">
        {tags.map((tag) => (
          <span key={tag} className="tag">{tag}<button type="button" aria-label={`Remover ${tag}`} onClick={() => onChange(tags.filter((entry) => entry !== tag))}>×</button></span>
        ))}
        <input id={id} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={handleKeyDown} onBlur={commit} placeholder="Digite e tecle Enter" />
      </div>
      {hint ? <small>{hint}</small> : null}
    </div>
  );
}
