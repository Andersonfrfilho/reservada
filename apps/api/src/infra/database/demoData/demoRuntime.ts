// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createApplication, type Application } from '@/app';
import { environment, resolveAppEnvironment } from '@/config/environment';
import { createStaffUserModule } from '@/modules/staff/staffUserModule';

import { database } from '../connection';
import { SIMULATOR_WHATSAPP_MODE } from './demoData.constant';

export class DemoNotAllowedError extends Error {
  constructor() {
    super('Dados de demonstração nunca entram em produção (APP_ENV=production).');
  }
}

// The seeder talks to the bot through the simulator path, whatever the deployment's mode is: nothing leaves for the Meta.
export async function createDemoApplication(): Promise<Application> {
  if (resolveAppEnvironment(environment) === 'production') throw new DemoNotAllowedError();
  const demoEnvironment = { ...environment, WHATSAPP_MODE: SIMULATOR_WHATSAPP_MODE } as const;
  return createApplication({ environment: demoEnvironment, database, userModule: await createStaffUserModule({ database, environment: demoEnvironment }) });
}
