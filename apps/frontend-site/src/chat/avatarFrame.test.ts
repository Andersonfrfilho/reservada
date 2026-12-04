// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, it } from 'bun:test';

import { coverRect } from './avatarFrame';

describe('coverRect', () => {
  it('fills the frame with a square picture', () => {
    expect(coverRect({ imageWidth: 512, imageHeight: 512, size: 128 })).toEqual({ x: 0, y: 0, width: 128, height: 128 });
  });

  it('keeps the top of a tall figure (head and hat) and centres it sideways', () => {
    expect(coverRect({ imageWidth: 400, imageHeight: 600, size: 100 })).toEqual({ x: 0, y: 0, width: 100, height: 150 });
  });

  it('centres a wide picture', () => {
    expect(coverRect({ imageWidth: 600, imageHeight: 400, size: 100 })).toEqual({ x: -25, y: 0, width: 150, height: 100 });
  });

  it('falls back to the frame for an empty picture', () => {
    expect(coverRect({ imageWidth: 0, imageHeight: 0, size: 64 })).toEqual({ x: 0, y: 0, width: 64, height: 64 });
  });
});
