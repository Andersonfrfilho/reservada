// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useId, type CSSProperties, type ReactNode } from 'react';

import { Chip } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';
import { HEX_COLOR_PATTERN, MINIMUM_TEXT_CONTRAST, contrastRatio } from '@/lib/themeColors';

type ColorFieldProps = {
  readonly label: string;
  readonly hint: string;
  readonly value: string;
  readonly productDefault: string;
  readonly presets: readonly string[];
  // Color the text sits on top of: the rating tells whether it stays readable.
  readonly textColor: string;
  readonly onChange: (value: string) => void;
};

// The color is data chosen by the owner, so it reaches the CSS as a custom property (the one place a style attribute is unavoidable).
function swatchStyle(color: string): CSSProperties {
  return { '--swatch': color } as CSSProperties;
}

function normalizeTyped(raw: string): string {
  const hex = raw.replace(/[^0-9a-fA-F]/g, '').slice(0, 6);
  return hex === '' ? '' : `#${hex}`;
}

// Native color inputs are not allowed: a hex field, a swatch and a short list of ready choices.
export function ColorField({ label, hint, value, productDefault, presets, textColor, onChange }: ColorFieldProps): ReactNode {
  const id = useId();
  const isComplete = HEX_COLOR_PATTERN.test(value);
  const ratio = isComplete ? contrastRatio(value, textColor) : undefined;
  const isReadable = ratio !== undefined && ratio >= MINIMUM_TEXT_CONTRAST;
  return (
    <div className="field color-field">
      <label htmlFor={id}>{label}</label>
      <div className="color-input">
        <span className="swatch is-current" style={swatchStyle(isComplete ? value : productDefault)} aria-hidden="true" />
        <input id={id} value={value} placeholder={productDefault} maxLength={7} spellCheck={false} aria-describedby={`${id}-hint`}
          onChange={(event) => onChange(normalizeTyped(event.target.value))} />
        {value ? <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange('')}>Usar padrão</button> : null}
      </div>
      <div className="swatch-row" role="group" aria-label={`Cores prontas para ${label.toLowerCase()}`}>
        {presets.map((preset) => (
          <button key={preset} type="button" className="swatch" style={swatchStyle(preset)} aria-label={`Usar ${preset}`} aria-pressed={value === preset} onClick={() => onChange(preset)} />
        ))}
      </div>
      <small id={`${id}-hint`}>{hint}</small>
      {ratio !== undefined ? (
        <Chip tone={isReadable ? 'green' : 'red'}>
          <Icon name={isReadable ? 'check' : 'close'} />{isReadable ? 'Boa leitura' : 'Pouco contraste'} · {ratio.toFixed(1).replace('.', ',')}:1
        </Chip>
      ) : null}
    </div>
  );
}
