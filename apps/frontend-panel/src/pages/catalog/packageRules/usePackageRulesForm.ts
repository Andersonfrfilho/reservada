// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState } from 'react';

import { errorMessage } from '@/api/http';
import { savePackageRules, type PackageRulesDraft, type RulesPackage } from '@/api/packageRulesApi';
import { useToast } from '@/ui/Toast';

export type PackageRulesForm = {
  readonly draft: PackageRulesDraft;
  readonly isDirty: boolean;
  readonly isSaving: boolean;
  readonly setDraft: (next: PackageRulesDraft) => void;
  readonly save: () => Promise<void>;
  readonly reset: () => void;
};

function draftOf(item: RulesPackage): PackageRulesDraft {
  return { details: item.details, resourceIds: item.resourceIds, holdsCheckoutDay: item.holdsCheckoutDay };
}

// Draft of one package's rules; saving sends rules and units together, and a 409 (two confirmed bookings would share
// a unit) keeps the draft so nothing typed is lost.
export function usePackageRulesForm(params: { readonly item: RulesPackage; readonly onSaved: () => void }): PackageRulesForm {
  const toast = useToast();
  const [draft, setDraft] = useState<PackageRulesDraft>(() => draftOf(params.item));
  const [isSaving, setIsSaving] = useState(false);
  const isDirty = JSON.stringify(draft) !== JSON.stringify(draftOf(params.item));

  async function save(): Promise<void> {
    setIsSaving(true);
    try {
      await savePackageRules({ packageId: params.item.id, draft });
      toast.success('Regras do pacote salvas.');
      params.onSaved();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return { draft, isDirty, isSaving, setDraft, save, reset: () => setDraft(draftOf(params.item)) };
}
