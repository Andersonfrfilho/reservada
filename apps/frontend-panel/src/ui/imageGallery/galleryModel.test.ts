import { describe, expect, test } from 'bun:test';

import { describeGroupMove, firstMemberPosition, groupDropIndex, stepSelection, isSameOrder, moveSelection, moveSelectionToEdge, selectRange } from './galleryModel';

const ORDER = ['a', 'b', 'c', 'd', 'e', 'f'];

describe('moveSelection', () => {
  test('keeps the relative order of the group, whatever the order of selectedIds', () => {
    expect(moveSelection({ order: ORDER, selectedIds: ['e', 'b'], targetIndex: 2 })).toEqual(['a', 'c', 'b', 'e', 'd', 'f']);
  });
  test('target inside the selected block counts positions without the group', () => {
    expect(moveSelection({ order: ORDER, selectedIds: ['b', 'c'], targetIndex: 1 })).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });
  test('empty selection or unknown ids change nothing', () => {
    expect(moveSelection({ order: ORDER, selectedIds: [], targetIndex: 0 })).toEqual(ORDER);
    expect(moveSelection({ order: ORDER, selectedIds: ['x'], targetIndex: 0 })).toEqual(ORDER);
  });
  test('ignores unknown ids next to known ones and counts duplicates once', () => {
    expect(moveSelection({ order: ORDER, selectedIds: ['x', 'c', 'c'], targetIndex: 0 })).toEqual(['c', 'a', 'b', 'd', 'e', 'f']);
  });
  test('clamps the target', () => {
    expect(moveSelection({ order: ORDER, selectedIds: ['a'], targetIndex: 99 })).toEqual(['b', 'c', 'd', 'e', 'f', 'a']);
    expect(moveSelection({ order: ORDER, selectedIds: ['f'], targetIndex: -3 })).toEqual(['f', 'a', 'b', 'c', 'd', 'e']);
  });
});

describe('moveSelectionToEdge', () => {
  test('start and end', () => {
    expect(moveSelectionToEdge({ order: ORDER, selectedIds: ['d', 'b'], edge: 'start' })).toEqual(['b', 'd', 'a', 'c', 'e', 'f']);
    expect(moveSelectionToEdge({ order: ORDER, selectedIds: ['d', 'b'], edge: 'end' })).toEqual(['a', 'c', 'e', 'f', 'b', 'd']);
  });
  test('no-op is detectable', () => {
    expect(isSameOrder(ORDER, moveSelectionToEdge({ order: ORDER, selectedIds: ['a', 'b'], edge: 'start' }))).toBe(true);
    expect(isSameOrder(ORDER, moveSelectionToEdge({ order: ORDER, selectedIds: [], edge: 'end' }))).toBe(true);
    expect(isSameOrder(ORDER, moveSelectionToEdge({ order: ORDER, selectedIds: ['a'], edge: 'end' }))).toBe(false);
  });
});

describe('groupDropIndex', () => {
  test('forward drop lands after the target, backward drop before it', () => {
    expect(groupDropIndex({ order: ORDER, groupIds: ['a', 'b'], anchorId: 'a', overId: 'e' })).toBe(3);
    expect(groupDropIndex({ order: ORDER, groupIds: ['e', 'f'], anchorId: 'f', overId: 'b' })).toBe(1);
  });
  test('drop on the group itself or an unknown card does nothing', () => {
    expect(groupDropIndex({ order: ORDER, groupIds: ['a', 'b'], anchorId: 'a', overId: 'b' })).toBeUndefined();
    expect(groupDropIndex({ order: ORDER, groupIds: ['a'], anchorId: 'a', overId: 'zz' })).toBeUndefined();
  });
});

describe('selectRange', () => {
  test('adds the cards between anchor and target in either direction', () => {
    expect([...selectRange({ order: ORDER, anchorId: 'b', targetId: 'd', current: new Set(['b']) })]).toEqual(['b', 'c', 'd']);
    expect(selectRange({ order: ORDER, anchorId: 'e', targetId: 'c', current: new Set() })).toEqual(new Set(['c', 'd', 'e']));
  });
  test('without anchor selects just the target', () => {
    expect(selectRange({ order: ORDER, anchorId: undefined, targetId: 'c', current: new Set() })).toEqual(new Set(['c']));
  });
});

describe('describeGroupMove', () => {
  test('singular and plural', () => {
    expect(describeGroupMove({ count: 1, destination: 'para a posição 2' })).toBe('1 foto movida para a posição 2.');
    expect(describeGroupMove({ count: 3, destination: 'para o início' })).toBe('3 fotos movidas para o início.');
  });
});

describe('groupDropIndex, harder cases', () => {
  test('non contiguous group with an anchor that is not the first member', () => {
    // group b,d,f; dragging d forward onto e: remaining = a,c,e so e is at 2 and the group lands after it.
    expect(groupDropIndex({ order: ORDER, groupIds: ['b', 'd', 'f'], anchorId: 'd', overId: 'e' })).toBe(3);
    // dragging d backward onto a: before a.
    expect(groupDropIndex({ order: ORDER, groupIds: ['b', 'd', 'f'], anchorId: 'd', overId: 'a' })).toBe(0);
  });
  test('dropping on the last card advances to the end', () => {
    const index = groupDropIndex({ order: ORDER, groupIds: ['a', 'b'], anchorId: 'a', overId: 'f' });
    expect(index).toBe(4);
    expect(moveSelection({ order: ORDER, selectedIds: ['a', 'b'], targetIndex: index ?? 0 })).toEqual(['c', 'd', 'e', 'f', 'a', 'b']);
  });
  test('dropping between members of the group does nothing', () => {
    expect(groupDropIndex({ order: ORDER, groupIds: ['b', 'd'], anchorId: 'b', overId: 'd' })).toBeUndefined();
  });
  test('a group that contains the last card', () => {
    const index = groupDropIndex({ order: ORDER, groupIds: ['e', 'f'], anchorId: 'f', overId: 'c' });
    expect(index).toBe(2);
    expect(moveSelection({ order: ORDER, selectedIds: ['e', 'f'], targetIndex: index ?? 0 })).toEqual(['a', 'b', 'e', 'f', 'c', 'd']);
  });
});

describe('selectRange, harder cases', () => {
  test('anchor outside the order selects just the target', () => {
    expect(selectRange({ order: ORDER, anchorId: 'zz', targetId: 'c', current: new Set(['a']) })).toEqual(new Set(['a', 'c']));
  });
  test('same card as the anchor', () => {
    expect(selectRange({ order: ORDER, anchorId: 'c', targetId: 'c', current: new Set() })).toEqual(new Set(['c']));
  });
  test('reverse shift range keeps the existing selection', () => {
    expect(selectRange({ order: ORDER, anchorId: 'e', targetId: 'c', current: new Set(['a', 'e']) })).toEqual(new Set(['a', 'c', 'd', 'e']));
  });
});

describe('non contiguous group beside itself', () => {
  test('dropping next to its own neighbours compacts the block, so it is not a no-op', () => {
    const next = moveSelection({ order: ORDER, selectedIds: ['b', 'd'], targetIndex: 1 });
    expect(next).toEqual(['a', 'b', 'd', 'c', 'e', 'f']);
    expect(isSameOrder(ORDER, next)).toBe(false);
  });
  test('an already compact block moved onto its own slot is a no-op', () => {
    expect(isSameOrder(ORDER, moveSelection({ order: ORDER, selectedIds: ['b', 'c'], targetIndex: 1 }))).toBe(true);
  });
});

describe('stepSelection and firstMemberPosition', () => {
  test('steps one slot and stays at the edges', () => {
    expect(stepSelection({ order: ORDER, selectedIds: ['c', 'd'], direction: -1 })).toEqual(['a', 'c', 'd', 'b', 'e', 'f']);
    expect(stepSelection({ order: ORDER, selectedIds: ['c', 'd'], direction: 1 })).toEqual(['a', 'b', 'e', 'c', 'd', 'f']);
    expect(stepSelection({ order: ORDER, selectedIds: ['a', 'b'], direction: -1 })).toEqual(ORDER);
    expect(stepSelection({ order: ORDER, selectedIds: ['e', 'f'], direction: 1 })).toEqual(ORDER);
  });
  test('position of the first member', () => {
    expect(firstMemberPosition({ order: ['c', 'a', 'b'], selectedIds: ['b', 'a'] })).toBe(2);
    expect(firstMemberPosition({ order: ORDER, selectedIds: [] })).toBe(0);
  });
});
