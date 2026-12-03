// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { attachTooltipDismiss } from './tooltipDismiss';

function keyEvent(key: string): Event & { key: string } {
  return Object.assign(new Event('keydown', { cancelable: true, bubbles: true }), { key });
}

function setup(isInside = false): { target: EventTarget; closed: () => number; detach: () => void } {
  const target = new EventTarget();
  let count = 0;
  const detach = attachTooltipDismiss({ target, isInside: () => isInside, close: () => { count += 1; } });
  return { target, closed: () => count, detach };
}

describe('attachTooltipDismiss', () => {
  test('Escape closes the tip and is swallowed, so the dialog around it never receives it', () => {
    const { target, closed } = setup();
    const event = keyEvent('Escape');
    let isStopped = false;
    event.stopPropagation = () => { isStopped = true; };
    target.dispatchEvent(event);
    expect(closed()).toBe(1);
    expect(event.defaultPrevented).toBe(true);
    expect(isStopped).toBe(true);
  });

  test('other keys are left alone', () => {
    const { target, closed } = setup();
    const event = keyEvent('Tab');
    target.dispatchEvent(event);
    expect(closed()).toBe(0);
    expect(event.defaultPrevented).toBe(false);
  });

  test('a press outside closes the tip; a press inside the trigger or the popup does not', () => {
    const outside = setup(false);
    outside.target.dispatchEvent(new Event('pointerdown'));
    expect(outside.closed()).toBe(1);
    const inside = setup(true);
    inside.target.dispatchEvent(new Event('pointerdown'));
    expect(inside.closed()).toBe(0);
  });

  test('after the cleanup nothing is listening: Escape reaches the dialog again', () => {
    const { target, closed, detach } = setup();
    detach();
    const event = keyEvent('Escape');
    target.dispatchEvent(event);
    target.dispatchEvent(new Event('pointerdown'));
    expect(closed()).toBe(0);
    expect(event.defaultPrevented).toBe(false);
  });
});
