// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createMetaWhatsAppQuickReplyRoutes, type MetaWhatsAppModule } from '@adatechnology/meta-whatsapp-module';
import type { UserModule } from '@adatechnology/user-module';
import { createModuleFetchRouter, type ModuleFetchRouter } from '@adatechnology/module-http/fetch';

import { PERMISSION, hasPermission } from '@/modules/staff/shared/permissions.constant';
import { toStaffRole } from '@/modules/staff/staffUsers.service';

const BEARER_PREFIX = 'Bearer ';
export const QUICK_REPLIES_BASE_PATH = '/v1/whatsapp';
const READ_SCOPE = 'quick-replies:read';
const WRITE_SCOPE = 'quick-replies:write';

// Quick replies of the SDK: staff with conversations:manage read them (the picker in the composer); only whoever has
// bot:manage (owner and manager) creates, edits and deletes them.
export function buildQuickRepliesHttp(params: { readonly whatsapp: Pick<MetaWhatsAppModule, 'quickReplies'>; readonly userModule: UserModule }): ModuleFetchRouter {
  return createModuleFetchRouter({
    routes: createMetaWhatsAppQuickReplyRoutes({ module: params.whatsapp, scopes: { read: [READ_SCOPE], write: [WRITE_SCOPE] } }),
    basePath: QUICK_REPLIES_BASE_PATH,
    authResolver: {
      resolve: async ({ headers }) => {
        const authorization = headers['authorization'];
        if (!authorization?.startsWith(BEARER_PREFIX)) return undefined;
        const claims = await params.userModule.verifyAccessToken(authorization.slice(BEARER_PREFIX.length));
        if (!claims?.companyId) return undefined;
        const role = toStaffRole(claims.role);
        if (!hasPermission({ role, permission: PERMISSION.CONVERSATIONS_MANAGE })) return undefined;
        const scopes = hasPermission({ role, permission: PERMISSION.BOT_MANAGE }) ? [READ_SCOPE, WRITE_SCOPE] : [READ_SCOPE];
        return { companyId: claims.companyId, userId: claims.sub, scopes };
      },
    },
  });
}
