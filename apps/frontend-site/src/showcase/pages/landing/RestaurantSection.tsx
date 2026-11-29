// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { t } from '../../../i18n/messages';
import { useIsTableBookingPublic, useSitePhotos, useSitePresentation } from '../../../context/SiteContext';
import { Icon } from '../../components/Icon';
import { PhotoImage } from '../../components/PhotoImage';
import { RestaurantContactButton } from '../../components/RestaurantContactButton';
import { useBooking } from '../../BookingContext';
import { RESTAURANT_OFFER_ID } from '../../buildOffers';

export function RestaurantSection(): ReactNode {
  const { openTable } = useBooking();
  const isTableBookingPublic = useIsTableBookingPublic();
  const photos = useSitePhotos();
  const sidePhoto = photos.restaurant[0] ?? photos.gallery[1];
  const { restaurant } = useSitePresentation();
  const heading = restaurant.headline !== '' ? restaurant.headline : restaurant.title !== '' ? restaurant.title : t('landing.restaurant.title');
  return (
    <section className="section section-warm" id="restaurante" data-preview-field="restaurant">
      <div className="split">
        <div data-reveal="">
          <span className="eyebrow-dark">{t('landing.restaurant.eyebrow')}</span>
          <h2>{heading}</h2>
          {(restaurant.hours.length > 0 || restaurant.amenities.length > 0 || restaurant.openToVisitors) && (
            <ul className="icon-list">
              {restaurant.hours.map((line) => <li key={line}><Icon name="clock" />{line}</li>)}
              {restaurant.amenities.map((line) => <li key={line}><Icon name="check-circle" />{line}</li>)}
              {restaurant.openToVisitors && <li><Icon name="users" />{t('landing.restaurant.openToVisitors')}</li>}
            </ul>
          )}
          <div className="button-row">
            {isTableBookingPublic ? <button type="button" className="btn btn-primary" onClick={openTable}><Icon name="utensils" />{t('landing.restaurant.bookTable')}</button> : <RestaurantContactButton className="btn btn-primary" />}
            <Link className="btn btn-ghost" to={`/detalhe?id=${RESTAURANT_OFFER_ID}`}><Icon name="camera" />{t('landing.restaurant.photosAndDetails')}</Link>
            <Link className="btn btn-ghost" to="/cardapio"><Icon name="utensils" />{t('landing.restaurant.viewMenu')}</Link>
          </div>
        </div>
        {sidePhoto !== undefined && (
          <div className="media media-tall" data-reveal="">
            <PhotoImage src={sidePhoto} alt="" loading="lazy" decoding="async" />
          </div>
        )}
      </div>
    </section>
  );
}
