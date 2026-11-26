// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createMetaWhatsAppQuickRepliesClient } from '@adatechnology/conversations-ui';

import { authorizedFetch } from '@/api/http';

// Routes of the meta-whatsapp-module (/v1/whatsapp/quick-replies); same bearer and session renewal as the rest of the panel.
export const quickRepliesApi = createMetaWhatsAppQuickRepliesClient({ baseUrl: '/v1/whatsapp', fetch: authorizedFetch });
