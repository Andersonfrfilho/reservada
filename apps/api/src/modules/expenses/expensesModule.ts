// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createExpenseModule, createExpenseRoutes, type ExpenseModule } from '@adatechnology/expense-module';
import { createModuleFetchRouter, type ModuleFetchRouter } from '@adatechnology/module-http/fetch';
import type { UserModule } from '@adatechnology/user-module';

import type { Database } from '@/infra/database/connection';
import { PERMISSION, hasPermission } from '@/modules/staff/shared/permissions.constant';
import { toStaffRole } from '@/modules/staff/staffUsers.service';

import { EXPENSE_TIME_ZONE, EXPENSES_BASE_PATH, EXPENSES_READ_SCOPE, EXPENSES_WRITE_SCOPE } from './expenses.constant';

const BEARER_PREFIX = 'Bearer ';

// Accounts to pay: the SDK module as it is (categories, fixed and one-off bills, installments, due dates, settlement). Nothing re-implemented here.
export function createReservadaExpenseModule(params: { readonly database: Database }): ExpenseModule {
  return createExpenseModule({ db: params.database, timeZone: EXPENSE_TIME_ZONE });
}

// `/v1/expense-*` and `/v1/expenses*`: the module's own routes, only for who manages the company's money (the owner). The company always comes from the token.
export function buildExpensesHttp(params: { readonly expenses: ExpenseModule; readonly userModule: UserModule }): ModuleFetchRouter {
  return createModuleFetchRouter({
    routes: createExpenseRoutes({ module: params.expenses }),
    basePath: EXPENSES_BASE_PATH,
    authResolver: {
      resolve: async ({ headers }) => {
        const authorization = headers['authorization'];
        if (!authorization?.startsWith(BEARER_PREFIX)) return undefined;
        const claims = await params.userModule.verifyAccessToken(authorization.slice(BEARER_PREFIX.length));
        if (!claims?.companyId || !hasPermission({ role: toStaffRole(claims.role), permission: PERMISSION.COMPANY_MANAGE })) return undefined;
        return { companyId: claims.companyId, userId: claims.sub, scopes: [EXPENSES_READ_SCOPE, EXPENSES_WRITE_SCOPE] };
      },
    },
  });
}
