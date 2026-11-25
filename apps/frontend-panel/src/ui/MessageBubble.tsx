// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { Message, MessageOption } from '@/api/types';
import { formatClock } from '@/lib/format';
import { renderWhatsappText } from '@/lib/whatsappText';

type MessageBubbleProps = {
  message: Message;
  isOutgoing: boolean;
  onPickOption?: (option: MessageOption) => void;
  isInteractive?: boolean;
};

export function MessageBubble({ message, isOutgoing, onPickOption, isInteractive = false }: MessageBubbleProps): ReactNode {
  const isReply = message.kind === 'interactive_reply';
  const showAuthor = message.author === 'staff' && message.staffName;
  return (
    <div className={isOutgoing ? 'wa-row is-out' : 'wa-row is-in'}>
      <div className="wa-bubble">
        {showAuthor ? <span className="wa-author">{message.staffName}</span> : null}
        {message.kind === 'unsupported' ? <em className="wa-unsupported">Mensagem de tipo não suportado</em> : null}
        <p className={isReply ? 'wa-reply' : undefined}>{renderWhatsappText(message.body)}</p>
        <span className="wa-meta">{formatClock(message.createdAt)}</span>
      </div>
      {message.options.length > 0 ? (
        <div className="wa-options" role={isInteractive ? 'group' : undefined} aria-label={isInteractive ? 'Opções' : undefined}>
          {message.options.map((option) =>
            isInteractive ? (
              <button key={option.id} type="button" className="wa-option" onClick={() => onPickOption?.(option)}>
                <strong>{option.title}</strong>
                {option.description ? <small>{option.description}</small> : null}
              </button>
            ) : (
              <span key={option.id} className="wa-option is-static">{option.title}</span>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
