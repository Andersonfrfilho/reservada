// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { saveCompanyProfile, type CompanyAddress, type CompanyData, type CompanyProfile } from '@/api/companyApi';
import { ApiError, errorMessage } from '@/api/http';
import { isValidCnpj } from '@/lib/cnpj';
import { isValidPhone } from '@/lib/phoneMask';
import { isValidPostalCode } from '@/lib/postalCode';

export type ProfileErrors = Partial<Record<'tradeName' | 'taxId' | 'email' | 'phone' | 'postalCode', string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateProfile(profile: CompanyProfile): ProfileErrors {
  const errors: ProfileErrors = {};
  if (!profile.tradeName.trim()) errors.tradeName = 'Informe o nome fantasia.';
  if (profile.taxId && !isValidCnpj(profile.taxId)) errors.taxId = 'CNPJ inválido: confira os números.';
  if (profile.email && !EMAIL_PATTERN.test(profile.email)) errors.email = 'E-mail inválido.';
  if (profile.phone && !isValidPhone(profile.phone)) errors.phone = 'Telefone inválido: use DDD + número.';
  if (profile.address.postalCode && !isValidPostalCode(profile.address.postalCode)) errors.postalCode = 'CEP inválido: são 8 números.';
  return errors;
}

function serverErrors(error: unknown): ProfileErrors {
  const details = error instanceof ApiError && Array.isArray(error.details) ? (error.details as { path?: string; message?: string }[]) : [];
  const errors: Record<string, string> = {};
  for (const detail of details) {
    const key = detail.path?.split('.').pop();
    if (key && detail.message) errors[key] = detail.message;
  }
  return errors;
}

export type CompanyProfileForm = {
  readonly draft: CompanyProfile;
  readonly errors: ProfileErrors;
  readonly isSaving: boolean;
  readonly isDirty: boolean;
  readonly setField: <TKey extends keyof Omit<CompanyProfile, 'address'>>(key: TKey, value: CompanyProfile[TKey]) => void;
  readonly setAddressField: <TKey extends keyof CompanyAddress>(key: TKey, value: CompanyAddress[TKey]) => void;
  readonly validateField: (key: keyof ProfileErrors) => void;
  readonly save: () => Promise<{ readonly isOk: boolean; readonly message: string }>;
};

export function useCompanyProfileForm(company: CompanyData | undefined): CompanyProfileForm {
  const [saved, setSaved] = useState<CompanyProfile | undefined>(company?.profile);
  const [draft, setDraft] = useState<CompanyProfile | undefined>(company?.profile);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => { setSaved(company?.profile); setDraft(company?.profile); }, [company]);

  const current = draft ?? EMPTY_PROFILE;
  function clearError(key: keyof ProfileErrors): void { setErrors((previous) => ({ ...previous, [key]: undefined })); }

  return {
    draft: current, errors, isSaving, isDirty: JSON.stringify(draft) !== JSON.stringify(saved),
    setField: (key, value) => { setDraft({ ...current, [key]: value }); if (key in errors) clearError(key as keyof ProfileErrors); },
    setAddressField: (key, value) => { setDraft({ ...current, address: { ...current.address, [key]: value } }); if (key === 'postalCode') clearError('postalCode'); },
    validateField: (key) => setErrors((previous) => ({ ...previous, [key]: validateProfile(current)[key] })),
    async save() {
      const found = validateProfile(current);
      setErrors(found);
      if (Object.keys(found).length > 0) return { isOk: false, message: 'Corrija os campos destacados.' };
      setIsSaving(true);
      try {
        const next = await saveCompanyProfile(current);
        setSaved(next);
        setDraft(next);
        return { isOk: true, message: 'Dados da empresa salvos.' };
      } catch (caught) {
        setErrors(serverErrors(caught));
        return { isOk: false, message: errorMessage(caught) };
      } finally {
        setIsSaving(false);
      }
    },
  };
}

const EMPTY_PROFILE: CompanyProfile = {
  tradeName: '', legalName: '', taxId: '', municipalRegistration: '', stateRegistration: '', email: '', phone: '',
  address: { postalCode: '', street: '', streetNumber: '', complement: '', district: '', city: '', state: '' },
};
