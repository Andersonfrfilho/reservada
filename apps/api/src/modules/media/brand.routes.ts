// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { MAXIMUM_PHOTO_BYTES } from '@/modules/catalog/productImages';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import { isBrandSlot, type BrandService, type BrandSlot } from './brand.service';

const TAG = 'Marca';

function slotOf(context: { readonly params: Readonly<Record<string, string>> }): BrandSlot {
  const slot = context.params['slot'] ?? '';
  if (!isBrandSlot(slot)) throw new NotFoundError('Imagem da marca');
  return slot;
}

export function buildBrandRoutes({ brandService }: { readonly brandService: BrandService }): RouteDefinition[] {
  const permission = PERMISSION.SETTINGS_MANAGE;
  return [
    defineRoute({
      method: 'GET', path: '/v1/settings/brand', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Imagens da marca da empresa',
      handler: async (context) => ({ data: await brandService.get(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/settings/brand/:slot', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, multipart: true,
      summary: 'Enviar logo, símbolo, versão clara ou favicon (slot: logo, mark, light, favicon, assistantAvatar, assistantFigure)',
      handler: async (context) => {
        const slot = slotOf(context);
        const file = context.formData?.get('file');
        if (!file || typeof file === 'string') throw new ValidationError('Envie a imagem no campo "file"');
        if (file.size > MAXIMUM_PHOTO_BYTES) throw new ValidationError('A imagem pode ter no máximo 2 MB');
        return { data: await brandService.replace({ ...actorOf(context), slot, bytes: new Uint8Array(await file.arrayBuffer()) }) };
      },
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/settings/brand/:slot', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Voltar à marca padrão neste slot',
      handler: async (context) => ({ data: await brandService.clear({ ...actorOf(context), slot: slotOf(context) }) }),
    }),
  ];
}
