// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { BrandIcon } from '../../components/BrandIcon';
import { t } from '../../i18n/messages';
import { trackWhatsAppClick } from '../../lib/tracking';
import { useWhatsAppUrl } from '../hooks/useWhatsAppUrl';
import { Icon } from './Icon';

// Primary action of the restaurant while public table booking is off: talk to the team on WhatsApp (the menu when there is no number).
export function RestaurantContactButton({ className }: { readonly className: string }): ReactNode {
  const whatsAppUrl = useWhatsAppUrl(t('offers.restaurant.whatsAppMessage'));
  if (whatsAppUrl === undefined) return <Link className={className} to="/cardapio"><Icon name="utensils" /><span>{t('offers.restaurant.viewMenu')}</span></Link>;
  return <a className={className} href={whatsAppUrl} onClick={trackWhatsAppClick} target="_blank" rel="noreferrer"><BrandIcon brand="whatsapp" className="icon-lg" /><span>{t('offers.restaurant.contactUs')}</span></a>;
}
