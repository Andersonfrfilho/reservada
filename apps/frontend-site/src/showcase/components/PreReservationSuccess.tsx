// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { Icon } from './Icon';
import { WhatsAppAlt } from './WhatsAppAlt';

type PreReservationSuccessProps = { readonly code: string; readonly title: string | undefined; readonly onClose: () => void };

export function PreReservationSuccess({ code, title, onClose }: PreReservationSuccessProps): ReactNode {
  return (
    <div className="success-panel" role="status">
      <svg className="success-check" viewBox="0 0 52 52" aria-hidden="true">
        <circle className="success-circle" cx="26" cy="26" r="24" fill="none" />
        <path className="success-tick" d="M14 27l8 8 16-17" fill="none" />
      </svg>
      <h3 tabIndex={-1}>Recebemos seu pedido</h3>
      <p className="success-code"><Icon name="receipt" /><span>Código <strong>{code}</strong></span></p>
      <p className="portal-note">
        <Icon name="message" />
        <span>
          Pré-reserva{title === undefined ? '' : ` de ${title}`} enviada. A equipe confirma a data e o valor, e você acompanha o status na Área do hóspede; nenhum pagamento foi feito.
        </span>
      </p>
      <div className="checkout-actions">
        <button type="button" className="btn btn-primary" onClick={onClose}><Icon name="check" /><span>Concluir</span></button>
        <Link className="btn btn-ghost" to="/conta" onClick={onClose}><Icon name="user" /><span>Acompanhar em Minha conta</span></Link>
        <WhatsAppAlt />
      </div>
    </div>
  );
}
