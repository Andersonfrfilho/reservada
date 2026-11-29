// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { ValidationError } from '@/shared/errors/AppError';

import { AmbientAudioTooLargeError, MAXIMUM_AMBIENT_AUDIO_BYTES } from './ambientAudio';
import type { AmbientAudioService } from './ambientAudio.service';

const TAG = 'Site';
const PATH = '/v1/settings/ambient-audio';

export function buildAmbientAudioRoutes({ ambientAudioService }: { readonly ambientAudioService: AmbientAudioService }): RouteDefinition[] {
  const permission = PERMISSION.SETTINGS_MANAGE;
  return [
    defineRoute({
      method: 'GET', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Áudio do som ambiente da empresa',
      handler: async (context) => ({ data: await ambientAudioService.get(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'POST', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, multipart: true,
      summary: 'Enviar o áudio do som ambiente (MP3, M4A, AAC, OGG, Opus ou WAV, até 8 MB)',
      handler: async (context) => {
        const file = context.formData?.get('file');
        if (!file || typeof file === 'string') throw new ValidationError('Envie o áudio no campo "file"');
        if (file.size > MAXIMUM_AMBIENT_AUDIO_BYTES) throw new AmbientAudioTooLargeError();
        return { data: await ambientAudioService.replace({ ...actorOf(context), bytes: new Uint8Array(await file.arrayBuffer()) }) };
      },
    }),
    defineRoute({
      method: 'DELETE', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Voltar ao som gerado (remove o áudio enviado)',
      handler: async (context) => ({ data: await ambientAudioService.clear(actorOf(context)) }),
    }),
  ];
}
