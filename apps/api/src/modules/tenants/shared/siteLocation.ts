// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SiteLocation } from '@/infra/database/schema';

export type SiteLocationInput = {
  readonly mapsUrl: string;
  readonly latitude: number | null;
  readonly longitude: number | null;
};

export type SiteLocationResult =
  | { readonly isValid: true; readonly location: SiteLocation | undefined }
  | { readonly isValid: false; readonly message: string };

const MAX_LATITUDE = 90;
const MAX_LONGITUDE = 180;
const MAPS_SHORT_HOST = 'maps.app.goo.gl';
const GOOGLE_HOSTS: readonly string[] = ['google.com', 'www.google.com', 'maps.google.com', 'google.com.br', 'www.google.com.br'];
const COORDINATE = '(-?\\d{1,3}(?:\\.\\d+)?)';
const COORDINATE_PATTERNS: readonly RegExp[] = [
  new RegExp(`[?&](?:q|query|destination|ll|center)=${COORDINATE},\\s*${COORDINATE}(?:[&#]|$)`),
  new RegExp(`/@${COORDINATE},${COORDINATE}[,/]`),
  new RegExp(`!3d${COORDINATE}!4d${COORDINATE}`),
];

function isInRange(latitude: number, longitude: number): boolean {
  return Math.abs(latitude) <= MAX_LATITUDE && Math.abs(longitude) <= MAX_LONGITUDE;
}

function parseMapsUrl(raw: string): URL | undefined {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '' || url.port !== '') return undefined;
  if (url.hostname === MAPS_SHORT_HOST) return url.pathname.length > 1 ? url : undefined;
  if (GOOGLE_HOSTS.includes(url.hostname) && url.pathname.startsWith('/maps')) return url;
  return undefined;
}

function extractCoordinates(url: URL): { latitude: number; longitude: number } | undefined {
  const text = decodeURIComponent(`${url.pathname}${url.search}${url.hash}`);
  for (const pattern of COORDINATE_PATTERNS) {
    const match = pattern.exec(text);
    if (match?.[1] !== undefined && match[2] !== undefined) return { latitude: Number(match[1]), longitude: Number(match[2]) };
  }
  return undefined;
}

export function buildRouteUrl(params: { readonly latitude: number; readonly longitude: number }): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${params.latitude},${params.longitude}`;
}

export function normalizeSiteLocation(input: SiteLocationInput): SiteLocationResult {
  const hasLatitude = input.latitude !== null;
  const hasLongitude = input.longitude !== null;
  if (hasLatitude !== hasLongitude) return { isValid: false, message: 'Informe latitude e longitude juntas' };
  let coordinates = input.latitude !== null && input.longitude !== null ? { latitude: input.latitude, longitude: input.longitude } : undefined;
  let mapsUrl: string | undefined;
  const raw = input.mapsUrl.trim();
  if (raw !== '') {
    const url = parseMapsUrl(raw);
    if (url === undefined) return { isValid: false, message: 'Use um link do Google Maps (maps.app.goo.gl ou google.com/maps)' };
    mapsUrl = url.href;
    coordinates ??= extractCoordinates(url);
  }
  if (coordinates !== undefined && !isInRange(coordinates.latitude, coordinates.longitude)) {
    return { isValid: false, message: 'Latitude vai de -90 a 90 e longitude de -180 a 180' };
  }
  if (coordinates === undefined && mapsUrl === undefined) return { isValid: true, location: undefined };
  const routeUrl = coordinates === undefined ? (mapsUrl ?? '') : buildRouteUrl(coordinates);
  return { isValid: true, location: { ...coordinates, ...(mapsUrl === undefined ? {} : { mapsUrl }), routeUrl } };
}
