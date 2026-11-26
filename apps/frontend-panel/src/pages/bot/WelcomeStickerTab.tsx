// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import {
  getWelcomeSticker, regenerateWelcomeSticker, saveWelcomeSticker, type StickerSendMode, type WelcomeSticker,
} from '@/api/welcomeStickerApi';
import { useResource } from '@/hooks/useResource';
import { Toggle } from '@/ui/Field';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@/styles/welcomeSticker.css';

const SEND_MODES: readonly { readonly id: StickerSendMode; readonly label: string; readonly hint: string }[] = [
  { id: 'first_contact', label: 'Só no primeiro contato', hint: 'A figurinha vai uma vez para cada pessoa que escreve pela primeira vez.' },
  { id: 'every_session', label: 'A cada nova conversa', hint: 'Vai de novo sempre que a pessoa começa uma conversa nova com o robô.' },
];

function StickerPreview({ sticker, isBusy, onRegenerate }: { sticker: WelcomeSticker; isBusy: boolean; onRegenerate: () => void }): ReactNode {
  return (
    <div className="sticker-preview">
      <div className="sticker-preview-frame">
        {sticker.previewUrl
          ? <img src={sticker.previewUrl} alt="Prévia da figurinha de boas-vindas" />
          : <p className="sticker-preview-empty">Envie o logo ou o símbolo em Empresa › Marca para gerar a figurinha.</p>}
      </div>
      <button type="button" className="btn btn-secondary btn-small" disabled={isBusy || !sticker.previewUrl} aria-busy={isBusy} onClick={onRegenerate}>Gerar de novo</button>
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

  const handleChange = (change: Partial<Pick<WelcomeSticker, 'isEnabled' | 'sendMode'>>): void => {
    void run(() => saveWelcomeSticker({ isEnabled: sticker.isEnabled, sendMode: sticker.sendMode, ...change }), 'Figurinha atualizada.');
  };

  return (
    <section className="card sticker-settings" aria-labelledby="sticker-title">
      <div>
        <h2 id="sticker-title">Figurinha de boas-vindas</h2>
        <p>O robô manda uma figurinha com a marca da empresa logo antes da mensagem de boas-vindas.</p>
        <Toggle label="Enviar figurinha de boas-vindas" isChecked={sticker.isEnabled} isDisabled={isBusy} onChange={(isEnabled) => handleChange({ isEnabled })} />
        <fieldset disabled={!sticker.isEnabled || isBusy}>
          <legend>Quando enviar</legend>
          {SEND_MODES.map((mode) => (
            <label key={mode.id} className="sticker-option">
              <input type="radio" name="sticker-send-mode" value={mode.id} checked={sticker.sendMode === mode.id} onChange={() => handleChange({ sendMode: mode.id })} />
              <span><strong>{mode.label}</strong><br /><small>{mode.hint}</small></span>
            </label>
          ))}
        </fieldset>
      </div>
      <StickerPreview sticker={sticker} isBusy={isBusy} onRegenerate={() => void run(regenerateWelcomeSticker, 'Figurinha gerada de novo.')} />
    </section>
  );
}
