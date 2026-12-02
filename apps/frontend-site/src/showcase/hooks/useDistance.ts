// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState } from 'react';

import { t } from '../../i18n/messages';

export type Coordinates = { readonly latitude: number; readonly longitude: number };

// Port of the prototype; the target is the point the owner set in the panel.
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

function haversineKm(origin: Coordinates, target: Coordinates): number {
  const latitudeDelta = toRadians(target.latitude - origin.latitude);
  const longitudeDelta = toRadians(target.longitude - origin.longitude);
  const chord = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(toRadians(origin.latitude)) * Math.cos(toRadians(target.latitude)) * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(chord));
}

function formatDriveTime(straightKm: number): string {
  const totalMinutes = Math.round((((straightKm * ROAD_FACTOR) / AVERAGE_SPEED_KMH) * 60) / 10) * 10;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return t('showcase.distance.driveMinutes', { minutes: Math.max(minutes, 10) });
  return minutes === 0 ? t('showcase.distance.driveHours', { hours }) : t('showcase.distance.driveHoursMinutes', { hours, minutes: String(minutes).padStart(2, '0') });
}

export function useDistance(target: Coordinates): { readonly state: DistanceState; readonly request: () => void } {
  const [state, setState] = useState<DistanceState>({ status: 'idle' });
  function request(): void {
    if (!('geolocation' in navigator)) return setState({ status: 'fallback' });
    setState({ status: 'loading' });
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const kilometers = Math.round(haversineKm(position.coords, target));
        setState({ status: 'ready', kilometers, driveTime: formatDriveTime(kilometers) });
      },
      () => setState({ status: 'fallback' }),
      { timeout: GEOLOCATION_TIMEOUT_MS, maximumAge: LOCATION_MAX_AGE_MS, enableHighAccuracy: false },
    );
    return undefined;
  }
  return { state, request };
}
