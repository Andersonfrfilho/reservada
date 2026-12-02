// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { AsyncLocalStorage } from 'node:async_hooks';

// The departure typed together with the arrival ("23/12\n26/12"), in the slash form the flow reads: it lives only for the turn that received it.
const scope = new AsyncLocalStorage<{ readonly checkOut: string }>();

export function runWithPendingCheckOut<TResult>(params: { readonly checkOut: string | undefined; readonly run: () => Promise<TResult> }): Promise<TResult> {
  return params.checkOut === undefined ? params.run() : scope.run({ checkOut: params.checkOut }, params.run);
}

export function pendingCheckOut(): string | undefined {
  return scope.getStore()?.checkOut;
}
