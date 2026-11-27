// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type CSSProperties, type ReactNode } from 'react';

import { applyThemePreset, removeThemePreset, type CompanyTheme, type ThemePreset } from '@/api/companyApi';
import { errorMessage } from '@/api/http';
import { useTenantBrand } from '@/brand/TenantBrandContext';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

type ThemePresetsSectionProps = {
  readonly presets: readonly ThemePreset[];
  readonly theme: CompanyTheme;
  readonly onApplied: (theme: CompanyTheme) => void;
  readonly onChanged: (presets: readonly ThemePreset[]) => void;
};

// The colors are data, so they reach the CSS as custom properties (the one place a style attribute is unavoidable).
function dotStyle(preset: ThemePreset): CSSProperties {
  return { '--swatch-background': preset.tokens.backgroundColor, '--swatch-primary': preset.tokens.primaryColor } as CSSProperties;
}

function themeOf(params: { readonly preset: ThemePreset; readonly current: CompanyTheme }): CompanyTheme {
  const { tokens } = params.preset;
  return {
    primaryColor: tokens.primaryColor, accentColor: tokens.accentColor, backgroundColor: tokens.backgroundColor, surfaceColor: tokens.surfaceColor,
    inkColor: tokens.inkColor, lineColor: tokens.lineColor ?? null, onPrimaryColor: tokens.onPrimaryColor ?? null, fontPairId: params.current.fontPairId,
  };
}

export function ThemePresetsSection({ presets, theme, onApplied, onChanged }: ThemePresetsSectionProps): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const brand = useTenantBrand();
  const [busyId, setBusyId] = useState<string | undefined>();

  async function handleApply(preset: ThemePreset): Promise<void> {
    const isConfirmed = await confirm({ title: `Aplicar a paleta ${preset.label}?`, message: 'As cores do site passam a ser as desta paleta. As fontes continuam como estão.', confirmLabel: 'Aplicar' });
    if (!isConfirmed) return;
    setBusyId(preset.id);
    try {
      await applyThemePreset(preset.id);
      onApplied(themeOf({ preset, current: theme }));
      brand.reload();
      toast.success(`Paleta ${preset.label} aplicada.`);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setBusyId(undefined);
    }
  }

  async function handleRemove(preset: ThemePreset): Promise<void> {
    const isConfirmed = await confirm({ title: `Remover a paleta ${preset.label}?`, message: 'Ela sai da lista de testes do site. O tema atual não muda.', confirmLabel: 'Remover', isDestructive: true });
    if (!isConfirmed) return;
    setBusyId(preset.id);
    try {
      onChanged(await removeThemePreset(preset.id));
      toast.success('Paleta removida.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setBusyId(undefined);
    }
  }

  if (presets.length === 0) return null;
  return (
    <section className="card company-card" aria-labelledby="company-theme-presets">
      <h2 id="company-theme-presets">Paletas para teste</h2>
      <p className="hint">No site de homologação aparece o botão &quot;Testar cores&quot; para comparar estas paletas. Em produção ele não aparece. Aplique a escolhida para torná-la o tema real do site.</p>
      <ul className="preset-list">
        {presets.map((preset) => (
          <li key={preset.id} className="preset-item">
            <span className="preset-dot" style={dotStyle(preset)} aria-hidden="true" />
            <span className="preset-label">{preset.label}</span>
            <button type="button" className="btn btn-primary" disabled={busyId !== undefined} onClick={() => void handleApply(preset)}><Icon name="check" />Aplicar como tema do site</button>
            <button type="button" className="btn btn-ghost" disabled={busyId !== undefined} onClick={() => void handleRemove(preset)}>Remover</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
