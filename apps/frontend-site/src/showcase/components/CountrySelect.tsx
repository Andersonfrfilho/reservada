// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { CURRENT_LOCALE } from '../../i18n/currentLocale';
import { t } from '../../i18n/messages';
import { buildCountryOptions } from '../../lib/countries';
import { SelectMenu } from './SelectMenu';

type CountrySelectProps = { readonly id: string; readonly value: string; readonly onChange: (code: string) => void };
type FlagSet = Readonly<Record<string, string>>;

// Flags are drawn SVGs (emoji flags do not render on Windows); the set loads on demand, in its own chunk, only when a country field shows up.
let flagSetPromise: Promise<FlagSet> | undefined;
const loadFlags = (): Promise<FlagSet> => (flagSetPromise ??= import('country-flag-icons/string/3x2').then((module) => module as unknown as FlagSet));

const flagSource = (svg: string): string => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

// The house select with a search box, every country by name in the page's language and its flag.
export function CountrySelect({ id, value, onChange }: CountrySelectProps): ReactNode {
  const [flags, setFlags] = useState<FlagSet | undefined>(undefined);
  useEffect(() => {
    let isActive = true;
    void loadFlags().then((loaded) => { if (isActive) setFlags(loaded); }).catch(() => undefined);
    return () => { isActive = false; };
  }, []);
  const options = useMemo(() => {
    const drawings = flags ?? {};
    const codes = flags === undefined ? [value] : Object.keys(drawings).filter((code) => /^[A-Z]{2}$/.test(code));
    return buildCountryOptions(codes, CURRENT_LOCALE, (code) => {
      const svg = drawings[code];
      return svg === undefined ? null : <img className="country-flag" src={flagSource(svg)} alt="" width={24} height={16} loading="lazy" />;
    });
  }, [flags, value]);
  return <SelectMenu id={id} label={t('forms.country.label')} value={value} options={options} onChange={onChange}
    searchLabel={t('forms.country.search')} emptyLabel={t('forms.country.empty')} />;
}
