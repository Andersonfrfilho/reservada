// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { hasOpenModal } from './modalOpenFlag';

const fakeRoot = (found: boolean): ParentNode => ({ querySelector: (selector: string) => (found && selector === '[aria-modal="true"]' ? {} : null) }) as unknown as ParentNode;

describe('hasOpenModal', () => {
  test('is true when a modal dialog is in the page', () => expect(hasOpenModal(fakeRoot(true))).toBe(true));
  test('is false without one', () => expect(hasOpenModal(fakeRoot(false))).toBe(false));
});
