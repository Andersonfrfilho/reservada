// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import type { SiteBookingResult } from '../../api/types';
import { formatFullDate } from '../stayDates';
import { Icon } from './Icon';

type TableBookingSuccessProps = { readonly result: SiteBookingResult; readonly date: Date | undefined; readonly time: string; readonly people: number; readonly onClose: () => void };

export function TableBookingSuccess({ result, date, time, people, onClose }: TableBookingSuccessProps): ReactNode {
  return (
    <div className="success-panel" role="status">
      <svg className="success-check" viewBox="0 0 52 52" aria-hidden="true">
        <circle className="success-circle" cx="26" cy="26" r="24" fill="none" />
        <path className="success-tick" d="M14 27l8 8 16-17" fill="none" />
      </svg>
      <h3 tabIndex={-1}>Pedido de mesa enviado</h3>
      <p className="success-code"><Icon name="receipt" /><span>Código <strong>{result.code}</strong></span></p>
      <p className="portal-note">
        <Icon name="utensils" />
        <span>{date === undefined ? '' : `${formatFullDate(date)} às ${time}, ${people} ${people === 1 ? 'pessoa' : 'pessoas'}. `}A equipe confirma a mesa e o status aparece na sua Área do hóspede.{result.orderCode !== null ? ` Seus pratos (pedido ${result.orderCode}) são pagos no local.` : ''}</span>
      </p>
      <div className="checkout-actions">
        <Link className="btn btn-primary" to="/conta" onClick={onClose}><Icon name="user" /><span>Acompanhar em Minha conta</span></Link>
        <button type="button" className="btn btn-ghost" onClick={onClose}><Icon name="check" /><span>Concluir</span></button>
      </div>
    </div>
  );
}
