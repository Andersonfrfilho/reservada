// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { Icon } from '../../components/Icon';
import { WhatsAppAlt } from '../../components/WhatsAppAlt';
import { useWhatsAppUrl } from '../../hooks/useWhatsAppUrl';

const BASE = import.meta.env.BASE_URL;

export function HeroSection(): ReactNode {
  const whatsAppUrl = useWhatsAppUrl();
  return (
    <section className="hero on-dark">
      <img className="hero-photo" src={`${BASE}photos/vista-aerea.webp`} alt="Vista aérea do Sítio da Véinha, com a mata, os lagos e a casa sede" fetchPriority="high" decoding="async" />
      <div className="hero-text">
        <span className="eyebrow hero-anim"><Icon name="map-pin" />Ibiraci-MG · perto da Serra da Canastra</span>
        <h1 className="hero-anim">Sítio da Véinha</h1>
        <p className="hero-lead hero-anim">Resort rural com jeito de casa de vó</p>
        <ul className="hero-facts hero-anim">
          <li><Icon name="coffee" />Café colonial nos chalés</li>
          <li><Icon name="sun" />Piscina natural, sauna e ofurô</li>
          <li><Icon name="flame" />Fogão a lenha</li>
        </ul>
        <div className="hero-actions hero-anim">
          <Link className="btn btn-light" to={{ hash: '#disponibilidade' }}><Icon name="calendar" />Ver datas e reservar</Link>
          {whatsAppUrl !== undefined && (
            <a className="btn btn-ghost-light" href={whatsAppUrl} target="_blank" rel="noreferrer"><Icon name="message" />Conversar</a>
          )}
          <WhatsAppAlt isLight />
        </div>
      </div>
      <img className="hero-logo hero-anim" src={`${BASE}logo-veinha-light.svg`} alt="Logotipo do Sítio da Véinha" width="220" height="358" />
    </section>
  );
}
