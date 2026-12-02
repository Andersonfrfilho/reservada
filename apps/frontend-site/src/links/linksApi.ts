// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createLinkHubFetchApi } from '@adatechnology/link-hub-ui';

// link-hub-ui over the public routes of link-hub-module (the default tenant's page; no login).
export const linksPublicApi = createLinkHubFetchApi({ baseUrl: '/v1/link-hub' });
