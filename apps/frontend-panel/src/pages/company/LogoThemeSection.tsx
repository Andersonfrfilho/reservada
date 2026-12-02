// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { buildThemeInput, saveCompanyTheme, type CompanyTheme } from '@/api/companyApi';
import { errorMessage } from '@/api/http';
import { useTenantBrand } from '@/brand/TenantBrandContext';
import { SwitchRow } from '@/notification/SwitchRow';
import { useToast } from '@/ui/Toast';

type LogoThemeSectionProps = { readonly theme: CompanyTheme; readonly onSaved: (theme: CompanyTheme) => void };

export function LogoThemeSection({ theme, onSaved }: LogoThemeSectionProps): ReactNode {
  const toast = useToast();
  const brand = useTenantBrand();
  const [isSaving, setIsSaving] = useState(false);

  async function handleToggle(): Promise<void> {
    if (isSaving) return;
    const isFollowing = !theme.isLogoFollowingTheme;
    setIsSaving(true);
    try {
      await saveCompanyTheme(buildThemeInput({ theme, changes: { isLogoFollowingTheme: isFollowing } }));
      onSaved({ ...theme, isLogoFollowingTheme: isFollowing });
      brand.reload();
      toast.success(isFollowing ? 'O logotipo agora acompanha as cores do tema.' : 'O logotipo voltou a aparecer como foi enviado.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="card company-card" aria-labelledby="company-logo-theme">
      <h2 id="company-logo-theme">Logotipo e tema</h2>
      <SwitchRow label="Logo acompanha as cores do tema" isOn={theme.isLogoFollowingTheme} onToggle={() => void handleToggle()}
        hint="No site, o logotipo é desenhado na cor do texto do tema (e em tom claro sobre a foto e o rodapé), no tema claro e no escuro. Use só com logotipo SVG ou PNG de uma cor com fundo transparente: imagens coloridas ou com fundo viram uma mancha. O ícone da aba não muda." />
    </section>
  );
}
