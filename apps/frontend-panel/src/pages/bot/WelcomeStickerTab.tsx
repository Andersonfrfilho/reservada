// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import {
  getWelcomeSticker, regenerateWelcomeSticker, saveWelcomeSticker, type StickerSendMode, type StickerStyle, type WelcomeSticker,
} from '@/api/welcomeStickerApi';
import { useResource } from '@/hooks/useResource';
import { removeBrandImage, uploadBrandImage } from '@/api/brandApi';
import type { ImageEditResult } from '@adatechnology/image-editor-ui';

import { Field, Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { PhotoEditorDialog, resultToFile } from '@/ui/PhotoEditorDialog';
import { FilePicker } from '@/ui/FilePicker';
import { AssistantFigureSection } from './AssistantFigureSection';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@/styles/welcomeSticker.css';

const SEND_MODES: readonly { readonly id: StickerSendMode; readonly label: string; readonly hint: string }[] = [
  { id: 'first_contact', label: 'Só no primeiro contato', hint: 'A figurinha vai uma vez para cada pessoa que escreve pela primeira vez.' },
  { id: 'every_session', label: 'A cada nova conversa', hint: 'Vai de novo sempre que a pessoa começa uma conversa nova com o robô.' },
];

const STYLES: readonly { readonly id: StickerStyle; readonly label: string; readonly hint: string }[] = [
  { id: 'light', label: 'Versão clara', hint: 'Usa a versão clara (branca) do logo. Aparece bem no tema escuro do WhatsApp.' },
  { id: 'outline', label: 'Com contorno branco', hint: 'O logo com uma borda branca grossa em volta, como figurinha recortada. Aparece nos temas claro e escuro.' },
  { id: 'avatar', label: 'Avatar', hint: 'O avatar do assistente em círculo, com o próprio fundo. Precisa da imagem do assistente (acima).' },
  { id: 'original', label: 'Logo original', hint: 'O logo como foi enviado, sem borda. Logo escuro some no tema escuro do WhatsApp.' },
];

type SegmentedChoiceProps<TId extends string> = {
  readonly label: string;
  readonly options: readonly { readonly id: TId; readonly label: string }[];
  readonly value: TId;
  readonly isDisabled: boolean;
  readonly onChange: (id: TId) => void;
};

function SegmentedChoice<TId extends string>({ label, options, value, isDisabled, onChange }: SegmentedChoiceProps<TId>): ReactNode {
  return (
    <div className="sticker-segmented segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button key={option.id} type="button" role="radio" aria-checked={value === option.id} disabled={isDisabled} className="segmented-option" onClick={() => onChange(option.id)}>{option.label}</button>
      ))}
    </div>
  );
}

function StickerPreview({ sticker, isBusy, onRegenerate }: { sticker: WelcomeSticker; isBusy: boolean; onRegenerate: () => void }): ReactNode {
  return (
    <div className="sticker-preview">
      {sticker.previewUrl ? (
        <div className="sticker-preview-pair">
          <figure className="sticker-preview-frame sticker-preview-light"><img src={sticker.previewUrl} alt="Figurinha sobre o fundo do tema claro do WhatsApp" /><figcaption>Tema claro</figcaption></figure>
          <figure className="sticker-preview-frame sticker-preview-dark"><img src={sticker.previewUrl} alt="Figurinha sobre o fundo do tema escuro do WhatsApp" /><figcaption>Tema escuro</figcaption></figure>
        </div>
      ) : (
        <div className="sticker-preview-frame"><p className="sticker-preview-empty">Envie o logo ou o símbolo em Empresa › Marca para gerar a figurinha.</p></div>
      )}
      <button type="button" className="btn btn-secondary btn-small" disabled={isBusy || !sticker.previewUrl} aria-busy={isBusy} onClick={onRegenerate}>Gerar de novo</button>
    </div>
  );
}

const AVATAR_TYPES = 'image/png,image/webp,image/jpeg';

type AssistantSectionProps = { readonly sticker: WelcomeSticker; readonly isBusy: boolean; readonly onNameSave: (name: string) => void; readonly onAvatarChange: (file: File | undefined) => void };

// The robot's persona: the name it introduces itself with ({{assistantName}}) and the picture its welcome sticker is drawn from.
function AssistantSection({ sticker, isBusy, onNameSave, onAvatarChange }: AssistantSectionProps): ReactNode {
  const [name, setName] = useState(sticker.assistantName);
  const [editingSource, setEditingSource] = useState<string>();
  const handlePick = (file: File): void => setEditingSource(URL.createObjectURL(file));
  const handleSave = (result: ImageEditResult): void => {
    onAvatarChange(resultToFile(result, 'assistant-avatar'));
    setEditingSource(undefined);
  };
  return (
    <div className="sticker-group">
      <h3 id="assistant-title">Assistente</h3>
      <Field label="Nome do assistente" hint="Aparece nas mensagens como {{assistantName}}. Vazio: usa o nome da empresa.">
        {(props) => <input {...props} maxLength={40} value={name} disabled={isBusy} onChange={(event) => setName(event.target.value)} onBlur={() => { if (name.trim() !== sticker.assistantName) onNameSave(name.trim()); }} />}
      </Field>
      <div className="brand-slot">
        {sticker.assistantAvatarUrl
          ? <button type="button" className="photo-thumb brand-thumb assistant-avatar-thumb" disabled={isBusy} aria-label="Recortar o avatar atual" onClick={() => setEditingSource(sticker.assistantAvatarUrl ?? undefined)}><span className="brand-preview" data-slot="assistantAvatar"><img src={sticker.assistantAvatarUrl} alt="Avatar atual do assistente" /></span><span className="photo-thumb-badge"><Icon name="edit" />Recortar</span></button>
          : <div className="brand-preview"><span>Sem avatar</span></div>}
        <div className="brand-actions">
          <FilePicker label={sticker.assistantAvatarUrl ? 'Trocar avatar' : 'Enviar avatar'} ariaLabel="Enviar avatar do assistente" accept={AVATAR_TYPES} isDisabled={isBusy} onPick={handlePick} />
          {sticker.assistantAvatarUrl ? <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={() => onAvatarChange(undefined)}>Remover</button> : null}
        </div>
      </div>
      {editingSource ? <PhotoEditorDialog source={editingSource} use="avatar" outputType="image/png" maxOutputSide={1024} isSaving={isBusy} onSave={handleSave} onClose={() => setEditingSource(undefined)} /> : null}
    </div>
  );
}

export function WelcomeStickerTab(): ReactNode {
  const toast = useToast();
  const resource = useResource(getWelcomeSticker, []);
  const [isBusy, setIsBusy] = useState(false);

  async function run(action: () => Promise<WelcomeSticker>, message: string): Promise<void> {
    setIsBusy(true);
    try {
      resource.setData(await action());
      toast.success(message);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  if (resource.isLoading && !resource.data) return <LoadingState />;
  if (resource.error && !resource.data) return <ErrorState message={resource.error} onRetry={resource.reload} />;
  const sticker = resource.data;
  if (!sticker) return null;

  const handleChange = (change: Partial<Pick<WelcomeSticker, 'isEnabled' | 'sendMode' | 'style' | 'assistantName' | 'isFabPeekEnabled'>>): void => {
    void run(() => saveWelcomeSticker({ isEnabled: sticker.isEnabled, sendMode: sticker.sendMode, style: sticker.style, ...change }), 'Figurinha atualizada.');
  };

  const handleAvatar = (file: File | undefined): void => {
    void run(async () => {
      if (file) await uploadBrandImage({ slot: 'assistantAvatar', file });
      else await removeBrandImage('assistantAvatar');
      return getWelcomeSticker();
    }, file ? 'Avatar atualizado.' : 'Avatar removido.');
  };

  const handleFigure = (file: File | undefined): void => {
    void run(async () => {
      if (file) await uploadBrandImage({ slot: 'assistantFigure', file });
      else await removeBrandImage('assistantFigure');
      return getWelcomeSticker();
    }, file ? 'Figura atualizada.' : 'Figura removida.');
  };

  return (
    <section className="card sticker-settings" aria-labelledby="sticker-title">
      <div>
        <AssistantSection key={sticker.assistantName} sticker={sticker} isBusy={isBusy} onNameSave={(assistantName) => handleChange({ assistantName })} onAvatarChange={handleAvatar} />
        <AssistantFigureSection sticker={sticker} isBusy={isBusy} onFigureChange={handleFigure} onPeekChange={(isFabPeekEnabled) => handleChange({ isFabPeekEnabled })} />
        <h2 id="sticker-title">Figurinha de boas-vindas</h2>
        <p>O robô manda uma figurinha com a marca da empresa logo antes da mensagem de boas-vindas.</p>
        <Toggle label="Enviar figurinha de boas-vindas" isChecked={sticker.isEnabled} isDisabled={isBusy} onChange={(isEnabled) => handleChange({ isEnabled })} />
        <div className="sticker-group">
          <h3 id="sticker-mode-title">Quando enviar</h3>
          <SegmentedChoice label="Quando enviar" options={SEND_MODES} value={sticker.sendMode} isDisabled={!sticker.isEnabled || isBusy} onChange={(sendMode) => handleChange({ sendMode })} />
          <p className="hint">{SEND_MODES.find((mode) => mode.id === sticker.sendMode)?.hint}</p>
        </div>
        <div className="sticker-group">
          <h3 id="sticker-style-title">Estilo da figurinha</h3>
          <SegmentedChoice label="Estilo da figurinha" options={STYLES} value={sticker.style} isDisabled={isBusy} onChange={(style) => handleChange({ style })} />
          <p className="hint">{STYLES.find((style) => style.id === sticker.style)?.hint}</p>
          {sticker.style === 'light' && !sticker.hasLightVariant ? <p className="hint">Esta empresa ainda não enviou a versão clara em Empresa › Marca; enquanto isso a figurinha usa o logo.</p> : null}
        </div>
      </div>
      <StickerPreview sticker={sticker} isBusy={isBusy} onRegenerate={() => void run(regenerateWelcomeSticker, 'Figurinha gerada de novo.')} />
    </section>
  );
}
