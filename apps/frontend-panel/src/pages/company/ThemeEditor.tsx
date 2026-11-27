// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';

import { saveCompanyTheme, type CompanyTheme, type FontPair } from '@/api/companyApi';
import { errorMessage } from '@/api/http';
import { buildThemeVariables } from '@/brand/applyTheme';
import { useTenantBrand } from '@/brand/TenantBrandContext';
import { HEX_COLOR_PATTERN, MINIMUM_TEXT_CONTRAST, TEXT_ON_ACCENT, TEXT_ON_PRIMARY, contrastRatio } from '@/lib/themeColors';
import { Icon } from '@/ui/Icon';
import { SelectMenu } from '@/ui/SelectMenu';
import { useToast } from '@/ui/Toast';

import { ColorField } from './ColorField';

const PRODUCT_PRIMARY = '#146466';
const PRODUCT_ACCENT = '#fbe6dc';
const PRIMARY_PRESETS = ['#146466', '#7a2e4d', '#1f4e8c', '#2f6b3a', '#8a4b12', '#4a3a8c'];
const ACCENT_PRESETS = ['#fbe6dc', '#e3eefb', '#e6f4dc', '#fdf1c9', '#f1e4f5', '#e9edee'];
const PREVIEW_FONTS_LINK_ID = 'tenant-theme-preview-fonts';

type ThemeDraft = { primaryColor: string; accentColor: string; fontPairId: string };

const EXTRA_COLOR_KEYS = ['backgroundColor', 'surfaceColor', 'inkColor', 'lineColor', 'onPrimaryColor'] as const;

function extraColorsOf(theme: CompanyTheme): Pick<CompanyTheme, (typeof EXTRA_COLOR_KEYS)[number]> {
  return { backgroundColor: theme.backgroundColor, surfaceColor: theme.surfaceColor, inkColor: theme.inkColor, lineColor: theme.lineColor, onPrimaryColor: theme.onPrimaryColor };
}

function toDraft(theme: CompanyTheme): ThemeDraft {
  return { primaryColor: theme.primaryColor ?? '', accentColor: theme.accentColor ?? '', fontPairId: theme.fontPairId };
}

function isAcceptable(params: { readonly color: string; readonly textColor: string }): boolean {
  if (params.color === '') return true;
  return HEX_COLOR_PATTERN.test(params.color) && contrastRatio(params.color, params.textColor) >= MINIMUM_TEXT_CONTRAST;
}

type ThemeEditorProps = { readonly theme: CompanyTheme; readonly fontPairs: readonly FontPair[]; readonly onSaved: (theme: CompanyTheme) => void };

export function ThemeEditor({ theme, fontPairs, onSaved }: ThemeEditorProps): ReactNode {
  const toast = useToast();
  const brand = useTenantBrand();
  const [draft, setDraft] = useState<ThemeDraft>(toDraft(theme));
  const [isSaving, setIsSaving] = useState(false);
  const pair = fontPairs.find((candidate) => candidate.id === draft.fontPairId) ?? fontPairs[0];
  const isDirty = JSON.stringify(draft) !== JSON.stringify(toDraft(theme));
  const canSave = isDirty && isAcceptable({ color: draft.primaryColor, textColor: theme.onPrimaryColor ?? TEXT_ON_PRIMARY }) && isAcceptable({ color: draft.accentColor, textColor: theme.inkColor ?? TEXT_ON_ACCENT });

  useEffect(() => { setDraft(toDraft(theme)); }, [theme]);

  useEffect(() => {
    const link = document.getElementById(PREVIEW_FONTS_LINK_ID) ?? Object.assign(document.createElement('link'), { id: PREVIEW_FONTS_LINK_ID, rel: 'stylesheet' });
    if (pair?.stylesheetUrl) { (link as HTMLLinkElement).href = pair.stylesheetUrl; document.head.append(link); } else link.remove();
    return () => link.remove();
  }, [pair]);

  const previewStyle = useMemo<CSSProperties>(() => buildThemeVariables({
    primaryColor: HEX_COLOR_PATTERN.test(draft.primaryColor) ? draft.primaryColor : null,
    accentColor: HEX_COLOR_PATTERN.test(draft.accentColor) ? draft.accentColor : null,
    fonts: pair ? { headingFamily: pair.headingFamily, bodyFamily: pair.bodyFamily, stylesheetUrl: null } : null,
  }) as CSSProperties, [draft, pair]);

  async function handleSave(): Promise<void> {
    setIsSaving(true);
    try {
      const extras = extraColorsOf(theme);
      await saveCompanyTheme({ ...draft, backgroundColor: extras.backgroundColor ?? '', surfaceColor: extras.surfaceColor ?? '', inkColor: extras.inkColor ?? '', lineColor: extras.lineColor ?? '', onPrimaryColor: extras.onPrimaryColor ?? '' });
      onSaved({ ...theme, primaryColor: draft.primaryColor || null, accentColor: draft.accentColor || null, fontPairId: draft.fontPairId });
      brand.reload();
      toast.success('Cores e fontes salvas.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="card company-card" aria-labelledby="company-theme">
      <h2 id="company-theme">Cores e fontes</h2>
      <p className="hint">O site e o painel passam a usar estas escolhas. Sem escolha, valem as cores e a fonte padrão do sistema.</p>
      <div className="theme-grid">
        <div className="theme-controls">
          <ColorField label="Cor principal" hint="Botões, links e destaques. Precisa ter contraste com o texto branco." value={draft.primaryColor} productDefault={PRODUCT_PRIMARY}
            presets={PRIMARY_PRESETS} textColor={TEXT_ON_PRIMARY} onChange={(primaryColor) => setDraft({ ...draft, primaryColor })} />
          <ColorField label="Cor de apoio" hint="Fundos suaves e etiquetas. Precisa ser clara para o texto escuro." value={draft.accentColor} productDefault={PRODUCT_ACCENT}
            presets={ACCENT_PRESETS} textColor={TEXT_ON_ACCENT} onChange={(accentColor) => setDraft({ ...draft, accentColor })} />
          <div className="field">
            <span className="field-label">Fontes</span>
            <SelectMenu id="company-fonts" label="Fontes" value={draft.fontPairId} onChange={(fontPairId) => setDraft({ ...draft, fontPairId })}
              options={fontPairs.map((option) => ({ id: option.id, label: option.label }))} />
          </div>
        </div>
        <div className="theme-preview" style={previewStyle} aria-label="Prévia">
          <p className="theme-preview-title">Sua pousada, do seu jeito</p>
          <p className="theme-preview-text">Assim ficam os títulos, o texto e as cores no site.</p>
          <div className="theme-preview-actions">
            <span className="theme-preview-button">Reservar</span>
            <span className="theme-preview-tag">Café da manhã incluso</span>
          </div>
        </div>
      </div>
      <div className="company-actions">
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={!canSave || isSaving} onClick={() => void handleSave()}><Icon name="check" />{isSaving ? 'Salvando…' : 'Salvar cores e fontes'}</button>
      </div>
    </section>
  );
}
