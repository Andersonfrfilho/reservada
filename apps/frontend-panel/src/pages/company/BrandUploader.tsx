// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import type { ImageEditResult } from '@adatechnology/image-editor-ui';

import { getBrand, removeBrandImage, uploadBrandImage, type BrandSlot, type BrandUrls } from '@/api/brandApi';
import { errorMessage } from '@/api/http';
import { useTenantBrand } from '@/brand/TenantBrandContext';
import { useResource } from '@/hooks/useResource';
import { FilePicker } from '@/ui/FilePicker';
import { Icon } from '@/ui/Icon';
import { PhotoEditorDialog, resultToFile } from '@/ui/PhotoEditorDialog';
import { Tooltip } from '@/ui/Tooltip';
import { useToast } from '@/ui/Toast';

type SlotDefinition = { slot: BrandSlot; urlKey: keyof BrandUrls; label: string; hint: string };

const SLOTS: readonly SlotDefinition[] = [
  { slot: 'logo', urlKey: 'logoUrl', label: 'Logo', hint: 'Versão completa, para fundo claro (painel e site).' },
  { slot: 'mark', urlKey: 'markUrl', label: 'Símbolo', hint: 'Só o desenho, sem o nome, para espaços pequenos.' },
  { slot: 'light', urlKey: 'lightUrl', label: 'Versão clara', hint: 'Para fundos escuros (rodapé e menu).' },
  { slot: 'favicon', urlKey: 'faviconUrl', label: 'Favicon', hint: 'Ícone da aba do navegador, quadrado.' },
];
const ACCEPTED_TYPES = 'image/png,image/webp,image/jpeg,image/svg+xml';

type BrandSlotCardProps = { definition: SlotDefinition; url: string | null; isBusy: boolean; onPick: (slot: BrandSlot, file: File) => void; onRemove: (slot: BrandSlot) => void; onEdit: (slot: BrandSlot) => void };

function BrandSlotCard({ definition, url, isBusy, onPick, onRemove, onEdit }: BrandSlotCardProps): ReactNode {
  return (
    <div className="brand-slot">
      {url ? (
        <button type="button" className="photo-thumb brand-thumb" disabled={isBusy} aria-label={`Editar ${definition.label}`} onClick={() => onEdit(definition.slot)}>
          <span className="brand-preview" data-slot={definition.slot}><img src={url} alt={`${definition.label} atual`} /></span>
          <span className="photo-thumb-badge"><Icon name="edit" />Editar</span>
        </button>
      ) : <div className="brand-preview" data-slot={definition.slot}><span>Padrão do sistema</span></div>}
      <strong>{definition.label}</strong>
      <Tooltip text={definition.hint}><small className="brand-hint">{definition.hint}</small></Tooltip>
      <div className="brand-actions">
        <FilePicker label={url ? 'Trocar' : 'Enviar'} ariaLabel={`Enviar ${definition.label}`} accept={ACCEPTED_TYPES} isDisabled={isBusy} onPick={(file) => onPick(definition.slot, file)} />
        {url ? <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={() => onRemove(definition.slot)}>Usar padrão</button> : null}
      </div>
    </div>
  );
}

export function BrandUploader(): ReactNode {
  const toast = useToast();
  const brand = useTenantBrand();
  const resource = useResource(getBrand, []);
  const [isBusy, setIsBusy] = useState(false);
  const [editingSlot, setEditingSlot] = useState<BrandSlot>();

  async function handleChange(action: () => Promise<BrandUrls>, successMessage: string): Promise<boolean> {
    setIsBusy(true);
    try {
      resource.setData(await action());
      brand.reload();
      toast.success(successMessage);
      return true;
    } catch (caught) {
      toast.error(errorMessage(caught));
      return false;
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSaveEdit(result: ImageEditResult): Promise<void> {
    if (!editingSlot) return;
    const isSaved = await handleChange(() => uploadBrandImage({ slot: editingSlot, file: resultToFile(result, editingSlot) }), 'Imagem atualizada.');
    if (isSaved) setEditingSlot(undefined);
  }

  const editingUrl = editingSlot ? resource.data?.[SLOTS.find((definition) => definition.slot === editingSlot)?.urlKey ?? 'logoUrl'] : null;

  return (
    <section className="card">
      <h2>Marca</h2>
      <p className="hint">PNG, WebP, JPEG ou SVG simples, até 2 MB. Sem imagem enviada, valem o nome e a marca padrão do sistema.</p>
      <div className="brand-grid">
        {SLOTS.map((definition) => (
          <BrandSlotCard key={definition.slot} definition={definition} url={resource.data?.[definition.urlKey] ?? null} isBusy={isBusy || resource.isLoading}
            onPick={(slot, file) => void handleChange(() => uploadBrandImage({ slot, file }), 'Imagem enviada.')}
            onRemove={(slot) => void handleChange(() => removeBrandImage(slot), 'Voltou para a imagem padrão.')} onEdit={setEditingSlot} />
        ))}
      </div>
      {editingSlot && editingUrl ? (
        <PhotoEditorDialog source={editingUrl} use="brand" outputType="image/png" maxOutputSide={1024} isSaving={isBusy} onSave={(result) => void handleSaveEdit(result)} onClose={() => setEditingSlot(undefined)} />
      ) : null}
    </section>
  );
}
