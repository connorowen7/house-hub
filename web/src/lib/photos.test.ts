import { describe, expect, it } from 'vitest';
import { mixed, photosForRound } from './photos';
import type { Photo } from './types';

const album = (n: number): Photo[] => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, house_id: 'h', path: `${i}`, added_by: null, created_at: '' }));
const ids = (l: Photo[]) => l.map((p) => p.id);

describe('photosForRound', () => {
  it('shows two photos every other time around, then moves on', () => {
    const a = album(5);
    expect([0, 1, 2, 3, 4, 5].map((r) => ids(photosForRound(a, r, 2)))).toEqual([[], ['p0', 'p1'], [], ['p2', 'p3'], [], ['p4', 'p0']]);
  });
  it('handles every time, off, one photo and an empty album', () => {
    expect(ids(photosForRound(album(3), 0, 1))).toEqual(['p0', 'p1']);
    expect(photosForRound(album(3), 1, 0)).toEqual([]);
    expect(ids(photosForRound(album(1), 3, 2))).toEqual(['p0']);
    expect(photosForRound([], 1, 2)).toEqual([]);
  });
});

describe('mixed', () => {
  it('keeps every photo, in an order that depends only on the seed', () => {
    const a = album(30);
    expect(ids(mixed(a, 7)).sort()).toEqual(ids(a).sort());
    expect(ids(mixed(a, 7))).toEqual(ids(mixed(a.slice().reverse(), 7)));
    expect(ids(mixed(a, 7))).not.toEqual(ids(mixed(a, 8)));
    expect(ids(mixed(a, 7))).not.toEqual(ids(a));
  });
});
