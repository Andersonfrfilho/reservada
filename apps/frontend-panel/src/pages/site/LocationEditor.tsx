// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { SiteLocation, SiteLocationInput } from '@/api/types';
import { Field } from '@/ui/Field';

export type LocationDraft = { mapsUrl: string; latitude: string; longitude: string };

const MAX_LATITUDE = 90;
const MAX_LONGITUDE = 180;

export function toLocationDraft(location: SiteLocation | undefined): LocationDraft {
  return {
    mapsUrl: location?.mapsUrl ?? '',
    latitude: location?.latitude === undefined ? '' : String(location.latitude),
    longitude: location?.longitude === undefined ? '' : String(location.longitude),
  };
}

function parseCoordinate(text: string): number | null {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : Number.NaN;
}

export function toLocationInput(draft: LocationDraft): SiteLocationInput {
  return { mapsUrl: draft.mapsUrl.trim(), latitude: parseCoordinate(draft.latitude), longitude: parseCoordinate(draft.longitude) };
}

export function validateLocationDraft(draft: LocationDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  const { latitude, longitude, mapsUrl } = toLocationInput(draft);
  if (Number.isNaN(latitude) || (latitude !== null && Math.abs(latitude) > MAX_LATITUDE)) errors.latitude = 'A latitude vai de -90 a 90.';
  if (Number.isNaN(longitude) || (longitude !== null && Math.abs(longitude) > MAX_LONGITUDE)) errors.longitude = 'A longitude vai de -180 a 180.';
  if ((latitude === null) !== (longitude === null)) errors.longitude = 'Informe latitude e longitude juntas.';
  if (mapsUrl !== '' && !mapsUrl.startsWith('https://')) errors.mapsUrl = 'Cole o link completo do Google Maps, começando com https://';
  return errors;
}

function buildPreviewUrl(draft: LocationDraft): string | undefined {
  const { latitude, longitude, mapsUrl } = toLocationInput(draft);
  if (latitude !== null && longitude !== null && Object.keys(validateLocationDraft(draft)).length === 0) {
    return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
  }
  return mapsUrl.startsWith('https://') ? mapsUrl : undefined;
}

type LocationEditorProps = { value: LocationDraft; errors: Record<string, string>; onChange: (draft: LocationDraft) => void };

export function LocationEditor({ value, errors, onChange }: LocationEditorProps): ReactNode {
  const previewUrl = buildPreviewUrl(value);
  return (
    <section className="card" data-preview-field="location">
      <h2>Localização do estabelecimento</h2>
      <p className="muted">Usada no botão "Como chegar" do site e da área do hóspede. Sem localização, o botão não aparece.</p>
      <div className="form-grid">
        <Field label="Link do Google Maps" hint="No Google Maps, abra o estabelecimento, toque em Compartilhar e em Copiar link; cole aqui. Links maps.app.goo.gl e google.com/maps servem." error={errors.mapsUrl}>
          {(props) => <input {...props} type="url" placeholder="https://maps.app.goo.gl/…" value={value.mapsUrl} onChange={(event) => onChange({ ...value, mapsUrl: event.target.value })} />}
        </Field>
        <Field label="Latitude" hint="Opcional. Ex.: -00.0000" error={errors.latitude}>
          {(props) => <input {...props} inputMode="decimal" value={value.latitude} onChange={(event) => onChange({ ...value, latitude: event.target.value })} />}
        </Field>
        <Field label="Longitude" hint="Opcional. Ex.: -00.0000" error={errors.longitude}>
          {(props) => <input {...props} inputMode="decimal" value={value.longitude} onChange={(event) => onChange({ ...value, longitude: event.target.value })} />}
        </Field>
      </div>
      <p className="muted">Com latitude e longitude, o site também mostra a distância até o estabelecimento. Com link curto, só o botão de rota.</p>
      {previewUrl ? <a className="btn btn-secondary btn-small" href={previewUrl} target="_blank" rel="noopener noreferrer">Abrir no mapa</a> : null}
    </section>
  );
}
