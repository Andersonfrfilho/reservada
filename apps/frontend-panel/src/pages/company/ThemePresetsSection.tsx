// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type CSSProperties, type ReactNode } from 'react';

import { applyThemePreset, removeThemePreset, saveThemeTester, type CompanyTheme, type ThemePreset } from '@/api/companyApi';
import { errorMessage } from '@/api/http';
import { useTenantBrand } from '@/brand/TenantBrandContext';
import { isLighterThan } from '@/lib/themeColors';
import { SwitchRow } from '@/notification/SwitchRow';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

type ThemePresetsSectionProps = {
  readonly presets: readonly ThemePreset[];
  readonly theme: CompanyTheme;
  readonly isTesterEnabled: boolean;
  readonly onApplied: (theme: CompanyTheme) => void;
  readonly onChanged: (presets: readonly ThemePreset[]) => void;
};

function isDarkPreset(preset: ThemePreset): boolean {
  return isLighterThan({ color: preset.tokens.inkColor, other: preset.tokens.backgroundColor });
}

// The colors are data, so they reach the CSS as custom properties (the one place a style attribute is unavoidable).
function dotStyle(preset: ThemePreset): CSSProperties {
  return { '--swatch-background': preset.tokens.backgroundColor, '--swatch-primary': preset.tokens.primaryColor } as CSSProperties;
}

function themeOf(params: { readonly preset: ThemePreset; readonly current: CompanyTheme }): CompanyTheme {
  const { tokens } = params.preset;
  // A night palette fills the dark side and leaves the light colors alone; any other palette keeps the dark side and the logo option.
  if (isDarkPreset(params.preset)) return { ...params.current, dark: tokens };
  return {
    dark: params.current.dark, isLogoFollowingTheme: params.current.isLogoFollowingTheme,
    primaryColor: tokens.primaryColor, accentColor: tokens.accentColor, backgroundColor: tokens.backgroundColor, surfaceColor: tokens.surfaceColor,
    inkColor: tokens.inkColor, lineColor: tokens.lineColor ?? null, onPrimaryColor: tokens.onPrimaryColor ?? null, fontPairId: params.current.fontPairId,
  };
}

export function ThemePresetsSection({ presets, theme, isTesterEnabled, onApplied, onChanged }: ThemePresetsSectionProps): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const brand = useTenantBrand();
  const [busyId, setBusyId] = useState<string | undefined>();
  const [isTesterOn, setIsTesterOn] = useState(isTesterEnabled);

  async function handleApply(preset: ThemePreset): Promise<void> {
    const isNight = isDarkPreset(preset);
    const isConfirmed = await confirm({
      title: `Aplicar a paleta ${preset.label}?`, confirmLabel: 'Aplicar',
      message: isNight ? 'A paleta vira o tema escuro do site (o botão claro/escuro aparece para os visitantes). As cores do tema claro não mudam.' : 'As cores do site passam a ser as desta paleta. As fontes continuam como estão.',
    });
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

  async function handleToggleTester(): Promise<void> {
    const next = !isTesterOn;
    try {
      await saveThemeTester(next);
      setIsTesterOn(next);
      toast.success(next ? 'O botão "Testar cores" volta a aparecer no site de homologação.' : 'O botão "Testar cores" foi removido do site.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    }
  }

  return (
    <section className="card company-card" aria-labelledby="company-theme-presets">
      <h2 id="company-theme-presets">Paletas para teste</h2>
      <SwitchRow label="Mostrar o botão &quot;Testar cores&quot; no site" isOn={isTesterOn} onToggle={() => void handleToggleTester()}
        hint="Desligue quando a empresa já escolheu o tema: o botão e as paletas deixam de ir para o site." />
      <p className="hint">No site de homologação aparece o botão &quot;Testar cores&quot; para comparar estas paletas. Em produção ele não aparece. Aplique a escolhida para torná-la o tema real do site.</p>
      {presets.length === 0 ? null : <ul className="preset-list">
        {presets.map((preset) => (
          <li key={preset.id} className="preset-item">
            <span className="preset-dot" style={dotStyle(preset)} aria-hidden="true" />
            <span className="preset-label">{preset.label}</span>
            <button type="button" className="btn btn-primary" disabled={busyId !== undefined} onClick={() => void handleApply(preset)}><Icon name="check" />{isDarkPreset(preset) ? 'Aplicar como tema escuro' : 'Aplicar como tema do site'}</button>
            <button type="button" className="btn btn-ghost" disabled={busyId !== undefined} onClick={() => void handleRemove(preset)}>Remover</button>
          </li>
        ))}
      </ul>}
    </section>
  );
}
