// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

type ReservationSuccessProps = {
  readonly code: string;
  readonly isGuestLoggedIn: boolean;
  readonly onNewRequest: () => void;
};

export function ReservationSuccess({ code, isGuestLoggedIn, onNewRequest }: ReservationSuccessProps): ReactNode {
  const search = window.location.search;
  return (
    <section className="success-panel" aria-labelledby="success-title" role="status">
      <p className="success-seal" aria-hidden="true">✓</p>
      <h2 id="success-title">Pedido enviado!</h2>
      <p>O código do seu pedido é</p>
      <p className="reservation-code">{code}</p>
      <ol className="next-steps">
        <li>Nossa equipe recebeu seu pedido de pré-reserva.</li>
        <li>Vamos confirmar a disponibilidade e os detalhes pelo seu WhatsApp.</li>
        <li>Nenhum pagamento é feito agora.</li>
      </ol>
      <Link className="btn btn-primary" to={{ pathname: '/conta', search }}>
        {isGuestLoggedIn ? 'Ver em Minhas reservas' : 'Criar conta para acompanhar'}
      </Link>
      <button type="button" className="btn btn-ghost" onClick={onNewRequest}>
        Fazer outro pedido
      </button>
    </section>
  );
}
