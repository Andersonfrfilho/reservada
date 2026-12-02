// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { WelcomeSticker } from '@/api/welcomeStickerApi';
import { Toggle } from '@/ui/Field';
import { FilePicker } from '@/ui/FilePicker';

const FIGURE_TYPES = 'image/png,image/webp';

type AssistantFigureSectionProps = {
  readonly sticker: WelcomeSticker;
  readonly isBusy: boolean;
  readonly onFigureChange: (file: File | undefined) => void;
  readonly onPeekChange: (isFabPeekEnabled: boolean) => void;
};

// The assistant's cut-out figure (transparent PNG/WebP) that peeks from behind the site's WhatsApp button, with a small greeting.
export function AssistantFigureSection({ sticker, isBusy, onFigureChange, onPeekChange }: AssistantFigureSectionProps): ReactNode {
  const { assistantFigureUrl } = sticker;
  return (
    <div className="sticker-group">
      <h3 id="assistant-figure-title">Figura do assistente no site</h3>
      <p className="hint">Imagem recortada (PNG ou WebP com fundo transparente) que espia por trás do botão do WhatsApp do site, com um balão de saudação. Sem figura, o botão fica como está.</p>
      <div className="brand-slot">
        <div className="brand-preview" data-slot="assistantFigure">
          {assistantFigureUrl ? <img src={assistantFigureUrl} alt="Figura atual do assistente" /> : <span>Sem figura</span>}
        </div>
        <div className="brand-actions">
          <FilePicker label={assistantFigureUrl ? 'Trocar figura' : 'Enviar figura'} ariaLabel="Enviar figura do assistente" accept={FIGURE_TYPES} isDisabled={isBusy} onPick={onFigureChange} />
          {assistantFigureUrl ? <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={() => onFigureChange(undefined)}>Remover</button> : null}
        </div>
      </div>
      <Toggle label="Mostrar a figura espiando no botão do WhatsApp" isChecked={sticker.isFabPeekEnabled} isDisabled={isBusy || !assistantFigureUrl} onChange={onPeekChange} />
    </div>
  );
}
