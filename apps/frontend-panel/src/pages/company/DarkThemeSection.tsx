// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';

import { buildThemeInput, saveCompanyTheme, type CompanyTheme, type ThemePresetColors } from '@/api/companyApi';
import { errorMessage } from '@/api/http';
import { useTenantBrand } from '@/brand/TenantBrandContext';
import { HEX_COLOR_PATTERN, darkThemeProblems, readableOnPrimary } from '@/lib/themeColors';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

import { ColorField } from './ColorField';

type DarkDraft = { primaryColor: string; accentColor: string; backgroundColor: string; surfaceColor: string; inkColor: string; onPrimaryColor: string };

const EXAMPLE: DarkDraft = { primaryColor: '#e2c97e', accentColor: '#24345a', backgroundColor: '#0d1526', surfaceColor: '#16213a', inkColor: '#e8ecf6', onPrimaryColor: '' };
const BACKGROUND_PRESETS = ['#0d1526', '#0e1a12', '#1a1613', '#151a22'];
const SURFACE_PRESETS = ['#16213a', '#17271b', '#262019', '#1f2631'];
const INK_PRESETS = ['#e8ecf6', '#e4eee0', '#f1e8de', '#e9edf2'];
const PRIMARY_PRESETS = ['#e2c97e', '#b4cf74', '#e5946a', '#c9d3df'];
const ACCENT_PRESETS = ['#24345a', '#2a4030', '#4a2f22', '#34404f'];

function toDraft(dark: ThemePresetColors | null): DarkDraft {
  if (!dark) return { primaryColor: '', accentColor: '', backgroundColor: '', surfaceColor: '', inkColor: '', onPrimaryColor: '' };
  return { primaryColor: dark.primaryColor, accentColor: dark.accentColor, backgroundColor: dark.backgroundColor, surfaceColor: dark.surfaceColor, inkColor: dark.inkColor, onPrimaryColor: dark.onPrimaryColor ?? '' };
}

function isComplete(draft: DarkDraft): boolean {
  return [draft.primaryColor, draft.accentColor, draft.backgroundColor, draft.surfaceColor, draft.inkColor].every((color) => HEX_COLOR_PATTERN.test(color))
    && (draft.onPrimaryColor === '' || HEX_COLOR_PATTERN.test(draft.onPrimaryColor));
}

function problemsOf(draft: DarkDraft): readonly string[] {
  if (!isComplete(draft)) return [];
  return darkThemeProblems({ ...draft, onPrimaryColor: draft.onPrimaryColor || readableOnPrimary(draft) });
}

// The colors are data, so they reach the CSS as custom properties (the one place a style attribute is unavoidable).
function previewStyle(draft: DarkDraft): CSSProperties {
  const shown = isComplete(draft) ? draft : EXAMPLE;
  return {
    '--night-background': shown.backgroundColor, '--night-surface': shown.surfaceColor, '--night-ink': shown.inkColor, '--night-primary': shown.primaryColor,
    '--night-accent': shown.accentColor, '--night-on-primary': shown.onPrimaryColor || readableOnPrimary(shown),
  } as CSSProperties;
}

type DarkThemeSectionProps = { readonly theme: CompanyTheme; readonly onSaved: (theme: CompanyTheme) => void };

export function DarkThemeSection({ theme, onSaved }: DarkThemeSectionProps): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const brand = useTenantBrand();
  const [draft, setDraft] = useState<DarkDraft>(toDraft(theme.dark));
  const [isSaving, setIsSaving] = useState(false);
  const problems = problemsOf(draft);
  const isDirty = JSON.stringify(draft) !== JSON.stringify(toDraft(theme.dark));
  const canSave = isDirty && isComplete(draft) && problems.length === 0;

  useEffect(() => { setDraft(toDraft(theme.dark)); }, [theme.dark]);

  async function persist(dark: ThemePresetColors | null, message: string): Promise<void> {
    setIsSaving(true);
    try {
      await saveCompanyTheme(buildThemeInput({ theme, changes: { dark } }));
      onSaved({ ...theme, dark });
      brand.reload();
      toast.success(message);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleSave(): Promise<void> {
    const dark: ThemePresetColors = {
      primaryColor: draft.primaryColor, accentColor: draft.accentColor, backgroundColor: draft.backgroundColor, surfaceColor: draft.surfaceColor, inkColor: draft.inkColor,
      ...(theme.dark?.lineColor ? { lineColor: theme.dark.lineColor } : {}), ...(draft.onPrimaryColor ? { onPrimaryColor: draft.onPrimaryColor } : {}),
    };
    await persist(dark, 'Tema escuro salvo.');
  }

  async function handleRemove(): Promise<void> {
    const isConfirmed = await confirm({ title: 'Remover o tema escuro?', message: 'O botão de tema escuro some do site e os visitantes voltam ao tema claro.', confirmLabel: 'Remover', isDestructive: true });
    if (isConfirmed) await persist(null, 'Tema escuro removido.');
  }

  return (
    <section className="card company-card" aria-labelledby="company-dark-theme">
      <h2 id="company-dark-theme">Tema escuro</h2>
      <p className="hint">Com estas cores o site ganha um botão de tema claro/escuro para o visitante (a escolha fica só no navegador dele; o padrão continua sendo o tema claro). Preencha as cinco cores principais; se não escolher o texto dos botões, o sistema usa o que lê melhor.</p>
      <div className="theme-grid">
        <div className="theme-controls">
          <ColorField label="Fundo da página" hint="Um tom bem escuro, como a noite no campo." value={draft.backgroundColor} productDefault={EXAMPLE.backgroundColor}
            presets={BACKGROUND_PRESETS} textColor={draft.inkColor || EXAMPLE.inkColor} onChange={(backgroundColor) => setDraft({ ...draft, backgroundColor })} />
          <ColorField label="Cartões e blocos" hint="Um pouco mais claro que o fundo." value={draft.surfaceColor} productDefault={EXAMPLE.surfaceColor}
            presets={SURFACE_PRESETS} textColor={draft.inkColor || EXAMPLE.inkColor} onChange={(surfaceColor) => setDraft({ ...draft, surfaceColor })} />
          <ColorField label="Texto" hint="Claro, para ler sobre o fundo escuro." value={draft.inkColor} productDefault={EXAMPLE.inkColor}
            presets={INK_PRESETS} textColor={draft.backgroundColor || EXAMPLE.backgroundColor} onChange={(inkColor) => setDraft({ ...draft, inkColor })} />
          <ColorField label="Cor principal" hint="Botões e links. Use uma cor clara e suave: cores muito vivas cansam no escuro." value={draft.primaryColor} productDefault={EXAMPLE.primaryColor}
            presets={PRIMARY_PRESETS} textColor={draft.backgroundColor || EXAMPLE.backgroundColor} onChange={(primaryColor) => setDraft({ ...draft, primaryColor })} />
          <ColorField label="Cor de apoio" hint="Fundo das etiquetas e faixas (o texto claro precisa ler sobre ela)." value={draft.accentColor} productDefault={EXAMPLE.accentColor}
            presets={ACCENT_PRESETS} textColor={draft.inkColor || EXAMPLE.inkColor} onChange={(accentColor) => setDraft({ ...draft, accentColor })} />
          <ColorField label="Texto dos botões (opcional)" hint="Em branco, o sistema escolhe entre branco, fundo e texto." value={draft.onPrimaryColor} productDefault={readableOnPrimary({ primaryColor: draft.primaryColor || EXAMPLE.primaryColor, backgroundColor: draft.backgroundColor || EXAMPLE.backgroundColor, inkColor: draft.inkColor || EXAMPLE.inkColor })}
            presets={[]} textColor={draft.primaryColor || EXAMPLE.primaryColor} onChange={(onPrimaryColor) => setDraft({ ...draft, onPrimaryColor })} />
        </div>
        <div className="night-preview" style={previewStyle(draft)} aria-label="Prévia do tema escuro">
          <p className="night-preview-title">Noite no campo</p>
          <div className="night-preview-card">
            <p>Assim ficam o texto e os cartões depois que o sol se põe.</p>
            <div className="night-preview-actions">
              <span className="night-preview-button">Reservar</span>
              <span className="night-preview-tag">Café da manhã incluso</span>
            </div>
          </div>
        </div>
      </div>
      {problems.length > 0 ? <ul className="theme-problems" role="alert">{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul> : null}
      <div className="company-actions">
        {theme.dark ? <button type="button" className="btn btn-ghost" disabled={isSaving} onClick={() => void handleRemove()}>Remover tema escuro</button> : null}
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={!canSave || isSaving} onClick={() => void handleSave()}><Icon name="check" />{isSaving ? 'Salvando…' : 'Salvar tema escuro'}</button>
      </div>
    </section>
  );
}
