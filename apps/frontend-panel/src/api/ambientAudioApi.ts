// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';
import type { AmbientAudioState } from './types';

export function getAmbientAudio(): Promise<AmbientAudioState> { return request('/settings/ambient-audio'); }

export function uploadAmbientAudio(file: File): Promise<AmbientAudioState> {
  const formData = new FormData();
  formData.append('file', file);
  return request('/settings/ambient-audio', { method: 'POST', formData });
}

export function removeAmbientAudio(): Promise<AmbientAudioState> {
  return request('/settings/ambient-audio', { method: 'DELETE' });
}
