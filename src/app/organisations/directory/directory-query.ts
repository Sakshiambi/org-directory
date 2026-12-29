import { ParamMap, Params } from '@angular/router';
import { toSearchKey } from '../normalise';
import { Organisation, STATUS_FILTERS } from '../organisation.model';

export type SortField = 'name' | 'createdAt';
export type SortDirection = 'asc' | 'desc';
export type StatusFilter = (typeof STATUS_FILTERS)[number];

/** Everything about the current view that lives in the URL (FR2: shareable filtered views). */
export interface DirectoryQuery {
  readonly q: string;
  readonly status: StatusFilter | null;
  readonly sort: SortField;
  readonly dir: SortDirection;
}

export const DEFAULT_QUERY: DirectoryQuery = { q: '', status: null, sort: 'name', dir: 'asc' };

/** First click on a column sorts in its most useful direction: A→Z, newest first. */
export const DEFAULT_DIRECTION: Record<SortField, SortDirection> = { name: 'asc', createdAt: 'desc' };

/** Unknown or hand-edited values fall back to defaults instead of breaking the page. */
export function parseQuery(params: ParamMap): DirectoryQuery {
  const status = params.get('status');
  const sort = params.get('sort');
  const dir = params.get('dir');
  return {
    q: params.get('q') ?? '',
    status: (STATUS_FILTERS as readonly string[]).includes(status ?? '') ? (status as StatusFilter) : null,
    sort: sort === 'name' || sort === 'createdAt' ? sort : DEFAULT_QUERY.sort,
    dir: dir === 'asc' || dir === 'desc' ? dir : DEFAULT_QUERY.dir,
  };
}

/** Defaults are written as null so they disappear from the URL and links stay short. */
export function toQueryParams(query: DirectoryQuery): Params {
  return {
    q: query.q === '' ? null : query.q,
    status: query.status,
    sort: query.sort === DEFAULT_QUERY.sort && query.dir === DEFAULT_QUERY.dir ? null : query.sort,
    dir: query.sort === DEFAULT_QUERY.sort && query.dir === DEFAULT_QUERY.dir ? null : query.dir,
  };
}

export function nextSort(query: DirectoryQuery, field: SortField): Pick<DirectoryQuery, 'sort' | 'dir'> {
  if (query.sort !== field) return { sort: field, dir: DEFAULT_DIRECTION[field] };
  return { sort: field, dir: query.dir === 'asc' ? 'desc' : 'asc' };
}

export function hasActiveFilters(query: DirectoryQuery): boolean {
  return query.q.trim() !== '' || query.status !== null;
}

/**
 * Filters then sorts. Records without a name or a valid date always go last,
 * whatever the direction, so the broken rows never crowd out the real ones.
 */
export function applyQuery(
  rows: readonly Organisation[],
  query: DirectoryQuery,
  collator: Intl.Collator,
): Organisation[] {
  const needle = toSearchKey(query.q);
  const filtered = rows.filter(
    (row) =>
      (needle === '' || row.searchName.includes(needle)) &&
      (query.status === null || row.status === query.status),
  );

  const sign = query.dir === 'asc' ? 1 : -1;
  const compare =
    query.sort === 'name'
      ? (a: Organisation, b: Organisation) => nullsLast(a.name, b.name, (x, y) => sign * collator.compare(x, y))
      : (a: Organisation, b: Organisation) => nullsLast(a.createdAt, b.createdAt, (x, y) => sign * (x - y));

  // Array.prototype.sort is stable, so equal rows keep their API order.
  return filtered.sort(compare);
}

function nullsLast<T>(a: T | null, b: T | null, compare: (a: T, b: T) => number): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return compare(a, b);
}
