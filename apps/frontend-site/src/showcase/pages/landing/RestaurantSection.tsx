// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useSitePhotos } from '../../../context/SiteContext';
import { Icon } from '../../components/Icon';
import { WhatsAppAlt } from '../../components/WhatsAppAlt';
import { useWhatsAppUrl } from '../../hooks/useWhatsAppUrl';
import { RESTAURANT_OFFER_ID } from '../../buildOffers';

export function RestaurantSection(): ReactNode {
  const whatsAppUrl = useWhatsAppUrl();
  const sidePhoto = useSitePhotos().gallery[1];
  return (
    <section className="section section-warm" id="restaurante">
      <div className="split">
        <div data-reveal="">
          <span className="eyebrow-dark">Restaurante</span>
          <h2>Comida mineira no fogão a lenha</h2>
          <ul className="icon-list">
            <li><Icon name="utensils" />Almoço sex a dom · 11h30–15h30</li>
            <li><Icon name="music" />Jantar com música ao vivo · sáb</li>
            <li><Icon name="leaf" />Horta e pomar do sítio</li>
            <li><Icon name="users" />Aberto a visitantes</li>
          </ul>
          <div className="button-row">
            {whatsAppUrl !== undefined && (
              <a className="btn btn-primary" href={whatsAppUrl} target="_blank" rel="noreferrer"><Icon name="utensils" />Reservar mesa</a>
            )}
            <Link className="btn btn-ghost" to={`/detalhe?id=${RESTAURANT_OFFER_ID}`}><Icon name="camera" />Fotos e detalhes</Link>
            <WhatsAppAlt />
          </div>
        </div>
        {sidePhoto !== undefined && (
          <div className="media media-tall" data-reveal="">
            <img src={sidePhoto} alt="" loading="lazy" decoding="async" />
          </div>
        )}
      </div>
    </section>
  );
}
