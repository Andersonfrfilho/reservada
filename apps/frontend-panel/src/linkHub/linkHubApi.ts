// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createLinkHubFetchApi } from '@adatechnology/link-hub-ui';

import { authorizedFetch } from '@/api/http';

// link-hub-ui over the link-hub-module admin routes (/v1/link-hub/links*), with the panel's bearer and session renewal.
export const linkHubAdminApi = createLinkHubFetchApi({ baseUrl: '/v1/link-hub', fetch: authorizedFetch });
