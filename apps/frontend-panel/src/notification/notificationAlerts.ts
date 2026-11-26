// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const STORAGE_KEY = 'reservada:bell-alerts';
const BEEP_FREQUENCY_HZ = 880;
const BEEP_SECONDS = 0.18;
const BEEP_VOLUME = 0.12;

export type AlertPreferences = { readonly isBrowserAlertOn: boolean; readonly isSoundOn: boolean };
export const DEFAULT_ALERT_PREFERENCES: AlertPreferences = { isBrowserAlertOn: false, isSoundOn: false };

// Per-device convenience: it only has to survive a reload, so a blocked storage just means the defaults.
export function loadAlertPreferences(): AlertPreferences {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (typeof stored !== 'object' || stored === null) return DEFAULT_ALERT_PREFERENCES;
    const { isBrowserAlertOn, isSoundOn } = stored as Partial<AlertPreferences>;
    return { isBrowserAlertOn: isBrowserAlertOn === true, isSoundOn: isSoundOn === true };
  } catch {
    return DEFAULT_ALERT_PREFERENCES;
  }
}

export function saveAlertPreferences(preferences: AlertPreferences): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences)); } catch { /* storage unavailable */ }
}

export function canShowBrowserAlert(): boolean {
  return typeof Notification !== 'undefined';
}

// Asked only from the switch the person clicked: browsers ignore (and users resent) a permission prompt on page load.
export async function requestBrowserAlertPermission(): Promise<boolean> {
  if (!canShowBrowserAlert()) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  return (await Notification.requestPermission()) === 'granted';
}

export function showBrowserAlert(params: { readonly title: string }): void {
  if (!canShowBrowserAlert() || Notification.permission !== 'granted') return;
  new Notification(params.title, { tag: 'reservada-bell' });
}

let audioContext: AudioContext | undefined;

export function playAlertSound(): void {
  try {
    audioContext ??= new AudioContext();
    void audioContext.resume();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.frequency.value = BEEP_FREQUENCY_HZ;
    gain.gain.value = BEEP_VOLUME;
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + BEEP_SECONDS);
  } catch { /* no audio available */ }
}
