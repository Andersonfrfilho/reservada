// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { CURRENT_LOCALE } from '../../i18n/currentLocale';
import { t } from '../../i18n/messages';
import { useSiteLocation } from '../hooks/useSiteLocation';
import { Icon } from './Icon';

const MAP_ZOOM = 14;

function buildEmbedUrl(params: { readonly latitude: number; readonly longitude: number }): string {
  const query = new URLSearchParams({ q: `${params.latitude},${params.longitude}`, z: String(MAP_ZOOM), hl: CURRENT_LOCALE, output: 'embed' });
  return `https://maps.google.com/maps?${query.toString()}`;
}

function buildWazeUrl(params: { readonly latitude: number; readonly longitude: number }): string {
  return `https://waze.com/ul?ll=${params.latitude},${params.longitude}&navigate=yes`;
}

// Google is only contacted after the visitor asks for the map: no third-party request on page load.
export function LocationMap(): ReactNode {
  const location = useSiteLocation();
  const [isMapShown, setIsMapShown] = useState(false);
  if (location === undefined || location.latitude === null || location.longitude === null) return null;
  const point = { latitude: location.latitude, longitude: location.longitude };
  return (
    <div className="location-map">
      {isMapShown ? (
        <iframe className="location-map-frame" src={buildEmbedUrl(point)} title={t('showcase.distance.mapTitle')} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
      ) : (
        <button type="button" className="location-map-placeholder" onClick={() => setIsMapShown(true)}>
          <Icon name="map-pin" /><span>{t('showcase.distance.showMap')}</span><small>{t('showcase.distance.mapPrivacy')}</small>
        </button>
      )}
      <a className="distance-route" href={buildWazeUrl(point)} target="_blank" rel="noopener noreferrer"><Icon name="car" /><span>{t('showcase.distance.openWaze')}</span></a>
    </div>
  );
}
