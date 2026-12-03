// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { isStoryPost } from './storyPost';

describe('isStoryPost', () => {
  test('matches the tag label ignoring case and accents', () => {
    expect(isStoryPost({ tags: ['nossa-historia'] })).toBe(true);
    expect(isStoryPost({ tags: ['x'], tagLabels: { x: 'NOSSA HISTÓRIA' } })).toBe(true);
    expect(isStoryPost({ tags: ['x'], tagLabels: { x: '  nossa   historia ' } })).toBe(true);
  });

  test('other tags and no tags are not stories', () => {
    expect(isStoryPost({ tags: ['eventos', 'historia'] })).toBe(false);
    expect(isStoryPost({ tags: [] })).toBe(false);
  });
});
