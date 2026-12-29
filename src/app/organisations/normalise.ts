import { DataIssue, KNOWN_STATUSES, KnownStatus, Organisation, OrganisationStatus } from './organisation.model';

/**
 * Turns raw API records into `Organisation`s.
 *
 * Rules (see DECISIONS.md, "Data handling"):
 * - Never drop a record: ops need to see bad rows to fix them.
 * - Only apply a fix when no information is lost or guessed: trim whitespace,
 *   lower-case a known status, parse "12" as 12.
 * - Anything else (the typo "actve", -1 members, "not a date") becomes null or
 *   `unknown`, and the record gets a `DataIssue` so the UI can flag it.
 */
export function normaliseOrganisations(raw: readonly unknown[]): Organisation[] {
  const records = raw.map((item) => normaliseRecord(item));
  const idCounts = countBy(records, (r) => r.id);
  // Same rule the create form enforces, so ops can see where existing data breaks it.
  const nameCounts = countBy(records, (r) => (r.name === null ? null : uniquenessKey(r.name)));

  const seen = new Map<string, number>();
  return records.map((record) => {
    const idPart = record.id === null ? 'no-id' : String(record.id);
    const occurrence = seen.get(idPart) ?? 0;
    seen.set(idPart, occurrence + 1);

    const issues: DataIssue[] = [...record.issues];
    if (record.id !== null && (idCounts.get(record.id) ?? 0) > 1) issues.push('duplicateId');
    if (record.name !== null && (nameCounts.get(uniquenessKey(record.name)) ?? 0) > 1) issues.push('duplicateName');
    return { ...record, key: `${idPart}#${occurrence}`, issues };
  });
}

function countBy<T, K>(items: readonly T[], keyOf: (item: T) => K | null): Map<K, number> {
  const counts = new Map<K, number>();
  for (const item of items) {
    const key = keyOf(item);
    if (key !== null) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

type Draft = Omit<Organisation, 'key'>;

function normaliseRecord(item: unknown): Draft {
  const source = isObject(item) ? item : {};
  const issues: DataIssue[] = [];

  const id = normaliseId(source['id']);
  if (id === null) issues.push('invalidId');

  const name = normaliseName(source['name']);
  if (name === null) issues.push('missingName');

  const { status, rawStatus } = normaliseStatus(source['status']);
  if (status === 'unknown') issues.push('unknownStatus');

  const memberCount = normaliseMemberCount(source['memberCount']);
  if (memberCount === 'invalid') issues.push('invalidMemberCount');

  const owner = normaliseOwnerEmail(source['owner']);
  if (owner.issue) issues.push(owner.issue);

  const createdAt = normaliseDate(source['createdAt']);
  if (createdAt === null) issues.push('invalidCreatedAt');

  return {
    id,
    name,
    searchName: name === null ? '' : toSearchKey(name),
    status,
    rawStatus,
    memberCount: memberCount === 'invalid' ? null : memberCount,
    ownerEmail: owner.email,
    createdAt,
    issues,
  };
}

/** Case-, accent- and width-insensitive key. Used for search and for the uniqueness rule. */
export function toSearchKey(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Key for the "name must be unique (case-insensitive)" rule. Stricter than
 * search on purpose: "Café" and "Cafe" are different names, "ACME" and "acme" are not.
 */
export function uniquenessKey(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

export function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normaliseId(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : null;
}

function normaliseName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function normaliseStatus(value: unknown): { status: OrganisationStatus; rawStatus: string | null } {
  if (typeof value !== 'string' || value.trim() === '') return { status: 'unknown', rawStatus: null };
  const lowered = value.trim().toLowerCase();
  if ((KNOWN_STATUSES as readonly string[]).includes(lowered)) {
    return { status: lowered as KnownStatus, rawStatus: null };
  }
  // Deliberately no fuzzy matching: "actve" is probably active, but showing a
  // suspended-looking org as active is worse than showing it as unknown.
  return { status: 'unknown', rawStatus: value.trim() };
}

function normaliseMemberCount(value: unknown): number | null | 'invalid' {
  if (value === null || value === undefined) return null; // optional field, not an error
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value >= 0 ? value : 'invalid';
  }
  if (typeof value === 'string' && /^\s*\d+\s*$/.test(value)) {
    return Number.parseInt(value, 10);
  }
  return 'invalid';
}

function normaliseOwnerEmail(value: unknown): { email: string | null; issue: DataIssue | null } {
  if (!isObject(value) || typeof value['email'] !== 'string' || value['email'].trim() === '') {
    return { email: null, issue: 'missingOwner' };
  }
  const email = value['email'].trim();
  return { email, issue: isValidEmail(email) ? null : 'invalidOwnerEmail' };
}

function normaliseDate(value: unknown): number | null {
  if (typeof value === 'number') {
    // Epoch milliseconds, as in record id 2.
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string' && ISO_DATE_PATTERN.test(value.trim())) {
    const ms = Date.parse(value.trim());
    return Number.isNaN(ms) ? null : ms;
  }
  // Anything else ("not a date", "03/04/2024") is rejected rather than guessed.
  return null;
}
