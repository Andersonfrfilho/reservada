// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { BrandIcon } from '../../components/BrandIcon';
import { useWhatsAppUrl } from '../hooks/useWhatsAppUrl';
import { Icon } from './Icon';

const RESTAURANT_MESSAGE = 'Olá! Gostaria de saber sobre o restaurante.';

// Primary action of the restaurant while public table booking is off: talk to the team on WhatsApp (the menu when there is no number).
export function RestaurantContactButton({ className }: { readonly className: string }): ReactNode {
  const whatsAppUrl = useWhatsAppUrl(RESTAURANT_MESSAGE);
  if (whatsAppUrl === undefined) return <Link className={className} to="/cardapio"><Icon name="utensils" /><span>Ver cardápio</span></Link>;
  return <a className={className} href={whatsAppUrl} target="_blank" rel="noreferrer"><BrandIcon brand="whatsapp" className="icon-lg" /><span>Fale conosco</span></a>;
}
