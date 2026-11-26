// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';
import type { ServicePackage } from './types';

export function listPackages(): Promise<ServicePackage[]> { return request('/packages'); }
