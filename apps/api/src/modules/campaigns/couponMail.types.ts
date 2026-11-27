// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { NotificationModuleConfig } from '@adatechnology/notification-module';

export type EmailChannelDefinition = NonNullable<NotificationModuleConfig['templateDefinitions']>[number];
