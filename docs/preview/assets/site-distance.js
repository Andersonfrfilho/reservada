// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  // Center of Ibiraci-MG: replace with the exact coordinates of the sítio before launch.
  const SITE_COORDINATES = { latitude: -20.461, longitude: -47.122 };
  const EARTH_RADIUS_KM = 6371;
  const ROAD_FACTOR = 1.25;
  const AVERAGE_SPEED_KMH = 70;
  const GEOLOCATION_TIMEOUT_MS = 8000;
  const ROUTE_URL = `https://www.google.com/maps/dir/?api=1&destination=${SITE_COORDINATES.latitude},${SITE_COORDINATES.longitude}`;
  const FALLBACK_TEXT = 'Sem problema: o sítio fica em Ibiraci-MG, perto de Franca-SP e da Serra da Canastra.';

  function toRadians(degrees) {
    return (degrees * Math.PI) / 180;
  }

  function haversineKm(origin, destination) {
    const latitudeDelta = toRadians(destination.latitude - origin.latitude);
    const longitudeDelta = toRadians(destination.longitude - origin.longitude);
    const chord = Math.sin(latitudeDelta / 2) ** 2 + Math.cos(toRadians(origin.latitude)) * Math.cos(toRadians(destination.latitude)) * Math.sin(longitudeDelta / 2) ** 2;
    return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(chord));
  }

  function formatDriveTime(straightKm) {
    const totalMinutes = Math.round(((straightKm * ROAD_FACTOR) / AVERAGE_SPEED_KMH) * 60 / 10) * 10;
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours === 0) return `${Math.max(minutes, 10)} min`;
    return minutes === 0 ? `${hours}h` : `${hours}h${String(minutes).padStart(2, '0')}`;
  }

  function distanceWidgetHtml() {
    return `<div class="distance-widget" data-distance><button type="button" class="btn btn-ghost btn-small" data-distance-trigger data-tip="Usa sua localização só neste navegador, sem salvar">${V.icon('map-pin')}<span>Ver distância até o sítio</span></button><div class="distance-result" data-distance-result aria-live="polite"></div><a class="distance-route" href="${ROUTE_URL}" target="_blank" rel="noopener noreferrer">${V.icon('compass')}<span>Abrir rota no Google Maps</span></a><p class="distance-privacy">${V.icon('lock')}<span>Sua localização é usada só no seu navegador e não é salva.</span></p></div>`;
  }

  function showResult(widget, html) {
    widget.querySelector('[data-distance-result]').innerHTML = html;
    widget.querySelector('[data-distance-trigger]').disabled = false;
  }

  function showDistance(widget, position) {
    const origin = { latitude: position.coords.latitude, longitude: position.coords.longitude };
    const kilometers = Math.round(haversineKm(origin, SITE_COORDINATES));
    showResult(widget, `<p class="distance-main"><strong>≈ ${kilometers.toLocaleString('pt-BR')} km de você</strong> <span>(em linha reta)</span></p><p class="distance-drive">${V.icon('car')}<span>De carro: cerca de ${formatDriveTime(kilometers)} <em>(estimativa)</em></span></p>`);
  }

  function showFallback(widget) {
    showResult(widget, `<p class="distance-fallback">${V.icon('map-pin')}<span>${FALLBACK_TEXT}</span></p>`);
  }

  function requestDistance(widget) {
    if (!('geolocation' in navigator)) return showFallback(widget);
    widget.querySelector('[data-distance-trigger]').disabled = true;
    widget.querySelector('[data-distance-result]').innerHTML = `<p class="distance-loading">${V.icon('clock')}<span>Buscando sua localização…</span></p>`;
    navigator.geolocation.getCurrentPosition(
      (position) => showDistance(widget, position),
      () => showFallback(widget),
      { timeout: GEOLOCATION_TIMEOUT_MS, maximumAge: 600000, enableHighAccuracy: false }
    );
  }

  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-distance-trigger]');
    if (trigger) requestDistance(trigger.closest('[data-distance]'));
  });

  V.distanceWidgetHtml = distanceWidgetHtml;
}(window));
