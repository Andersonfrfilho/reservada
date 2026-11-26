// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState } from 'react';

// Port of docs/preview/assets/site-distance.js. Center of Ibiraci-MG until the owner sends the sítio's exact point.
export const SITE_COORDINATES = { latitude: -20.461, longitude: -47.122 } as const;
export const MAPS_ROUTE_URL = `https://www.google.com/maps/dir/?api=1&destination=${SITE_COORDINATES.latitude},${SITE_COORDINATES.longitude}`;
const EARTH_RADIUS_KM = 6371;
const ROAD_FACTOR = 1.25;
const AVERAGE_SPEED_KMH = 70;
const GEOLOCATION_TIMEOUT_MS = 8000;
const LOCATION_MAX_AGE_MS = 600_000;

export type DistanceState =
  | { readonly status: 'idle' | 'loading' | 'fallback' }
  | { readonly status: 'ready'; readonly kilometers: number; readonly driveTime: string };

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function haversineKm(latitude: number, longitude: number): number {
  const latitudeDelta = toRadians(SITE_COORDINATES.latitude - latitude);
  const longitudeDelta = toRadians(SITE_COORDINATES.longitude - longitude);
  const chord = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(toRadians(latitude)) * Math.cos(toRadians(SITE_COORDINATES.latitude)) * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(chord));
}

function formatDriveTime(straightKm: number): string {
  const totalMinutes = Math.round((((straightKm * ROAD_FACTOR) / AVERAGE_SPEED_KMH) * 60) / 10) * 10;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${Math.max(minutes, 10)} min`;
  return minutes === 0 ? `${hours}h` : `${hours}h${String(minutes).padStart(2, '0')}`;
}

export function useDistance(): { readonly state: DistanceState; readonly request: () => void } {
  const [state, setState] = useState<DistanceState>({ status: 'idle' });
  function request(): void {
    if (!('geolocation' in navigator)) return setState({ status: 'fallback' });
    setState({ status: 'loading' });
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const kilometers = Math.round(haversineKm(position.coords.latitude, position.coords.longitude));
        setState({ status: 'ready', kilometers, driveTime: formatDriveTime(kilometers) });
      },
      () => setState({ status: 'fallback' }),
      { timeout: GEOLOCATION_TIMEOUT_MS, maximumAge: LOCATION_MAX_AGE_MS, enableHighAccuracy: false },
    );
    return undefined;
  }
  return { state, request };
}
