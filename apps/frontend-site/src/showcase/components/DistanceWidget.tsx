// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { SITE_COORDINATES, useDistance } from '../hooks/useDistance';
import { Icon } from './Icon';

const ROUTE_URL = `https://www.google.com/maps/dir/?api=1&destination=${SITE_COORDINATES.latitude},${SITE_COORDINATES.longitude}`;
const FALLBACK_TEXT = 'Sem problema: o sítio fica em Ibiraci-MG, perto de Franca-SP e da Serra da Canastra.';

export function DistanceWidget(): ReactNode {
  const { state, request } = useDistance();
  return (
    <div className="distance-widget">
      <button type="button" className="btn btn-ghost btn-small" disabled={state.status === 'loading'} title="Usa sua localização só neste navegador, sem salvar" onClick={request}>
        <Icon name="map-pin" /><span>Ver distância até o sítio</span>
      </button>
      <div className="distance-result" aria-live="polite">
        {state.status === 'loading' && <p className="distance-loading"><Icon name="clock" /><span>Buscando sua localização…</span></p>}
        {state.status === 'fallback' && <p className="distance-fallback"><Icon name="map-pin" /><span>{FALLBACK_TEXT}</span></p>}
        {state.status === 'ready' && (
          <>
            <p className="distance-main"><strong>≈ {state.kilometers.toLocaleString('pt-BR')} km de você</strong> <span>(em linha reta)</span></p>
            <p className="distance-drive"><Icon name="car" /><span>De carro: cerca de {state.driveTime} <em>(estimativa)</em></span></p>
          </>
        )}
      </div>
      <a className="distance-route" href={ROUTE_URL} target="_blank" rel="noopener noreferrer"><Icon name="compass" /><span>Abrir rota no Google Maps</span></a>
      <p className="distance-privacy"><Icon name="lock" /><span>Sua localização é usada só no seu navegador e não é salva.</span></p>
    </div>
  );
}
