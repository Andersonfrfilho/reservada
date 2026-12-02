// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { SiteLocation } from '../../api/types';
import { useSiteIdentity } from '../../context/SiteContext';
import { formatNumber } from '../../i18n/formatters';
import { t } from '../../i18n/messages';
import { tNodes } from '../../i18n/tNodes';
import { useDistance } from '../hooks/useDistance';
import { useSiteLocation } from '../hooks/useSiteLocation';
import { Icon } from './Icon';


function RouteLink({ routeUrl }: { readonly routeUrl: string }): ReactNode {
  return <a className="distance-route" href={routeUrl} target="_blank" rel="noopener noreferrer"><Icon name="compass" /><span>{t('showcase.distance.openRoute')}</span></a>;
}

function DistanceWithCoordinates({ latitude, longitude, routeUrl }: { readonly latitude: number; readonly longitude: number; readonly routeUrl: SiteLocation['routeUrl'] }): ReactNode {
  const { state, request } = useDistance({ latitude, longitude });
  const { placeLabel } = useSiteIdentity();
  const fallbackText = placeLabel === '' ? t('showcase.distance.fallbackNoPlace') : t('showcase.distance.fallbackPlace', { place: placeLabel });
  return (
    <div className="distance-widget" data-preview-field="location">
      <button type="button" className="btn btn-ghost btn-small" disabled={state.status === 'loading'} title={t('showcase.distance.privacyTip')} onClick={request}>
        <Icon name="map-pin" /><span>{t('showcase.distance.see')}</span>
      </button>
      <div className="distance-result" aria-live="polite">
        {state.status === 'loading' && <p className="distance-loading"><Icon name="clock" /><span>{t('showcase.distance.loading')}</span></p>}
        {state.status === 'fallback' && <p className="distance-fallback"><Icon name="map-pin" /><span>{fallbackText}</span></p>}
        {state.status === 'ready' && (
          <>
            <p className="distance-main"><strong>{t('showcase.distance.away', { kilometers: formatNumber(state.kilometers) })}</strong> <span>{t('showcase.distance.straight')}</span></p>
            <p className="distance-drive"><Icon name="car" /><span>{tNodes('showcase.distance.drive', { estimate: <em>{t('showcase.distance.estimate')}</em> }, { time: state.driveTime })}</span></p>
          </>
        )}
      </div>
      <RouteLink routeUrl={routeUrl} />
      <p className="distance-privacy"><Icon name="lock" /><span>{t('showcase.distance.privacy')}</span></p>
    </div>
  );
}

export function DistanceWidget(): ReactNode {
  const location = useSiteLocation();
  if (location === undefined) return null;
  if (location.latitude === null || location.longitude === null) return <div className="distance-widget"><RouteLink routeUrl={location.routeUrl} /></div>;
  return <DistanceWithCoordinates latitude={location.latitude} longitude={location.longitude} routeUrl={location.routeUrl} />;
}
