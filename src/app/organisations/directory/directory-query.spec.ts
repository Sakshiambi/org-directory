import { convertToParamMap } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { normaliseOrganisations } from '../normalise';
import { DEFAULT_QUERY, applyQuery, nextSort, parseQuery, toQueryParams } from './directory-query';

const rows = normaliseOrganisations([
  { id: 1, name: 'beta', status: 'active', createdAt: '2024-01-01T00:00:00Z' },
  { id: 2, name: null, status: 'ACTIVE', createdAt: '2025-01-01T00:00:00Z' },
  { id: 3, name: 'Alpha', status: 'suspended', createdAt: 'not a date' },
  { id: 4, name: 'Café Zürich', status: 'actve', createdAt: '2023-01-01T00:00:00Z' },
]);
const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const names = (list: typeof rows) => list.map((r) => r.name);

describe('parseQuery / toQueryParams', () => {
  it('falls back to defaults for junk values', () => {
    expect(parseQuery(convertToParamMap({ status: 'deleted', sort: 'owner', dir: 'up' }))).toEqual(DEFAULT_QUERY);
  });

  it('round-trips a filtered view and keeps default values out of the URL', () => {
    const query = { q: 'glo', status: 'unknown' as const, sort: 'createdAt' as const, dir: 'desc' as const };
    expect(parseQuery(convertToParamMap(toQueryParams(query)))).toEqual(query);
    expect(toQueryParams(DEFAULT_QUERY)).toEqual({ q: null, status: null, sort: null, dir: null });
  });
});

describe('applyQuery', () => {
  it('sorts by name case-insensitively with unnamed rows last in both directions', () => {
    expect(names(applyQuery(rows, DEFAULT_QUERY, collator))).toEqual(['Alpha', 'beta', 'Café Zürich', null]);
    expect(names(applyQuery(rows, { ...DEFAULT_QUERY, dir: 'desc' }, collator))).toEqual([
      'Café Zürich',
      'beta',
      'Alpha',
      null,
    ]);
  });

  it('sorts by date with invalid dates last', () => {
    const sorted = applyQuery(rows, { ...DEFAULT_QUERY, sort: 'createdAt', dir: 'desc' }, collator);
    expect(sorted.map((r) => r.id)).toEqual([2, 1, 4, 3]);
  });

  it('searches ignoring case and accents', () => {
    expect(names(applyQuery(rows, { ...DEFAULT_QUERY, q: 'CAFE zur' }, collator))).toEqual(['Café Zürich']);
  });

  it('filters by normalised status, including unknown', () => {
    expect(applyQuery(rows, { ...DEFAULT_QUERY, status: 'active' }, collator).map((r) => r.id)).toEqual([1, 2]);
    expect(applyQuery(rows, { ...DEFAULT_QUERY, status: 'unknown' }, collator).map((r) => r.id)).toEqual([4]);
  });
});

describe('nextSort', () => {
  it('toggles direction on the same column and uses the column default on a new one', () => {
    expect(nextSort(DEFAULT_QUERY, 'name')).toEqual({ sort: 'name', dir: 'desc' });
    expect(nextSort(DEFAULT_QUERY, 'createdAt')).toEqual({ sort: 'createdAt', dir: 'desc' });
  });
});
