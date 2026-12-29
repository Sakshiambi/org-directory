import { describe, expect, it } from 'vitest';
import { normaliseOrganisations, toSearchKey } from './normalise';

// The raw fixture from the brief, verbatim.
const FIXTURE: unknown[] = [
  { id: 1, name: 'Northwind Traders', status: 'active', memberCount: 42, owner: { email: 'ops@northwind.example' }, createdAt: '2024-03-11T09:12:00Z' },
  { id: 2, name: '', status: 'ACTIVE', memberCount: '12', owner: { email: 'a@b.example' }, createdAt: 1710150720000 },
  { id: 3, name: null, status: 'Active', memberCount: -1, createdAt: '2024-01-02T00:00:00Z' },
  { id: 42, name: 'Globex Corporation', status: 'suspended', memberCount: 7, owner: { email: 'hq@globex.example' }, createdAt: '2023-11-30T14:45:10Z' },
  { id: 42, name: 'Globex Corporation Ltd', status: 'actve', memberCount: 7, owner: { email: 'hq@globex.example' }, createdAt: '2023-11-30T14:45:10Z' },
  { id: 6, name: 'شركة الأمل 🚀', status: 'active', memberCount: 3, owner: { email: 'info@amal.example' }, createdAt: '2025-06-01T08:00:00Z' },
  { id: 7, name: 'The Very Long Organisation Name', status: 'inactive', memberCount: 0, owner: { email: 'long@example.com' }, createdAt: '2024-07-19T16:20:00Z' },
  { id: 8, name: 'Initech', status: null, memberCount: null, owner: { email: 'not-an-email' }, createdAt: 'not a date' },
];

describe('normaliseOrganisations', () => {
  const rows = normaliseOrganisations(FIXTURE);
  const byIndex = (i: number) => rows[i]!;

  it('keeps every record, including broken ones', () => {
    expect(rows).toHaveLength(FIXTURE.length);
  });

  it('leaves a clean record untouched and issue-free', () => {
    expect(byIndex(0)).toMatchObject({
      id: 1,
      name: 'Northwind Traders',
      status: 'active',
      memberCount: 42,
      ownerEmail: 'ops@northwind.example',
      createdAt: Date.parse('2024-03-11T09:12:00Z'),
      issues: [],
    });
  });

  it('gives duplicate ids unique keys and flags both records', () => {
    const globex = rows.filter((r) => r.id === 42);
    expect(globex.map((r) => r.key)).toEqual(['42#0', '42#1']);
    expect(globex.every((r) => r.issues.includes('duplicateId'))).toBe(true);
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });

  it('flags names that repeat case-insensitively, like the create form would refuse', () => {
    const [a, b, c] = normaliseOrganisations([{ name: 'Acme' }, { name: ' ACME ' }, { name: 'Acme Ltd' }]);
    expect(a!.issues).toContain('duplicateName');
    expect(b!.issues).toContain('duplicateName');
    expect(c!.issues).not.toContain('duplicateName');
  });

  it('treats empty and null names as missing', () => {
    expect(byIndex(1).name).toBeNull();
    expect(byIndex(2).name).toBeNull();
    expect(byIndex(1).issues).toContain('missingName');
  });

  it('lower-cases known statuses but does not guess typos', () => {
    expect(byIndex(1).status).toBe('active');
    expect(byIndex(2).status).toBe('active');
    expect(byIndex(4)).toMatchObject({ status: 'unknown', rawStatus: 'actve' });
    expect(byIndex(7)).toMatchObject({ status: 'unknown', rawStatus: null });
  });

  it('parses numeric strings, rejects negatives, allows null member counts', () => {
    expect(byIndex(1).memberCount).toBe(12);
    expect(byIndex(2).memberCount).toBeNull();
    expect(byIndex(2).issues).toContain('invalidMemberCount');
    expect(byIndex(7).memberCount).toBeNull();
    expect(byIndex(7).issues).not.toContain('invalidMemberCount');
  });

  it('handles missing owners and invalid emails differently', () => {
    expect(byIndex(2)).toMatchObject({ ownerEmail: null });
    expect(byIndex(2).issues).toContain('missingOwner');
    expect(byIndex(7)).toMatchObject({ ownerEmail: 'not-an-email' });
    expect(byIndex(7).issues).toContain('invalidOwnerEmail');
  });

  it('accepts ISO strings and epoch milliseconds, rejects junk dates', () => {
    expect(byIndex(1).createdAt).toBe(1710150720000);
    expect(byIndex(7).createdAt).toBeNull();
    expect(byIndex(7).issues).toContain('invalidCreatedAt');
    expect(normaliseOrganisations([{ createdAt: '03/04/2024' }])[0]!.createdAt).toBeNull();
  });

  it('keeps non-Latin names intact', () => {
    expect(byIndex(5).name).toBe('شركة الأمل 🚀');
  });

  it('survives values that are not objects at all', () => {
    const [row] = normaliseOrganisations([null]);
    expect(row).toMatchObject({ id: null, name: null, status: 'unknown', key: 'no-id#0' });
  });
});

describe('toSearchKey', () => {
  it('ignores case, accents and extra whitespace', () => {
    expect(toSearchKey('  Café   ZÜRICH ')).toBe('cafe zurich');
  });

  it('keeps Arabic text searchable', () => {
    expect(toSearchKey('شركة الأمل')).toContain('شركة');
  });
});
