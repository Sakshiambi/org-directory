// Generates public/data/organisations.json (137 records).
//
// The first 8 records are the assessment fixture, copied verbatim.
// The remaining 129 are deterministic variations (seeded PRNG) that keep
// every quirk of the original: duplicate ids, empty/null names, status
// casing and typos, numeric strings and negative member counts, missing
// owners, invalid emails, epoch-millisecond and unparseable dates, RTL text,
// emoji and very long names.
//
// Run: node scripts/generate-fixture.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TOTAL = 137;

const original = [
  { id: 1, name: 'Northwind Traders', status: 'active', memberCount: 42, owner: { email: 'ops@northwind.example' }, createdAt: '2024-03-11T09:12:00Z' },
  { id: 2, name: '', status: 'ACTIVE', memberCount: '12', owner: { email: 'a@b.example' }, createdAt: 1710150720000 },
  { id: 3, name: null, status: 'Active', memberCount: -1, createdAt: '2024-01-02T00:00:00Z' },
  { id: 42, name: 'Globex Corporation', status: 'suspended', memberCount: 7, owner: { email: 'hq@globex.example' }, createdAt: '2023-11-30T14:45:10Z' },
  { id: 42, name: 'Globex Corporation Ltd', status: 'actve', memberCount: 7, owner: { email: 'hq@globex.example' }, createdAt: '2023-11-30T14:45:10Z' },
  { id: 6, name: 'شركة الأمل 🚀', status: 'active', memberCount: 3, owner: { email: 'info@amal.example' }, createdAt: '2025-06-01T08:00:00Z' },
  { id: 7, name: 'The Very Long Organisation Name That Somebody Actually Typed Into The Field Because Nobody Validated It And It Keeps Going Well Past Any Reasonable Column Width And Still Has Not Stopped', status: 'inactive', memberCount: 0, owner: { email: 'long@example.com' }, createdAt: '2024-07-19T16:20:00Z' },
  { id: 8, name: 'Initech', status: null, memberCount: null, owner: { email: 'not-an-email' }, createdAt: 'not a date' },
];

// Mulberry32: tiny seeded PRNG so the file is reproducible.
function prng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = prng(20240311);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const chance = (p) => rand() < p;

const baseNames = [
  'Acme Logistics', 'Umbrella Health', 'Stark Fabrication', 'Wayne Foundation', 'Hooli Cloud',
  'Pied Piper Data', 'Vandelay Industries', 'Soylent Foods', 'Tyrell Systems', 'Cyberdyne Robotics',
  'Wonka Confectionery', 'Oceanic Airlines', 'Monarch Solutions', 'Blue Sun Retail', 'Gringotts Finance',
  'Dunder Paper', 'Prestige Worldwide', 'Bluth Property', 'Sterling Cooper', 'Massive Dynamic',
  'Aperture Labs', 'Black Mesa Research', 'Nakatomi Trading', 'Oscorp Biotech', 'Virtucon',
  'Kokusai Denki 株式会社', 'Müller & Söhne GmbH', 'Société Générale des Eaux', 'Ñandú Cooperativa',
  'مؤسسة النور', 'חברת אור', 'Café Zürich ☕', 'Rocket Start 🚀', 'São Paulo Têxtil',
];

// Status values as they appear in the wild: mostly fine, some shouty, some typos, some null.
const statuses = [
  'active', 'active', 'active', 'active', 'inactive', 'inactive', 'suspended',
  'ACTIVE', 'Active', 'Inactive', 'SUSPENDED', ' active ', 'actve', 'suspnded', null, '',
];

const domains = ['example', 'example.com', 'example.org'];

function slug(s) {
  return s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '').slice(0, 12) || 'org';
}

function variedName(i) {
  const r = rand();
  if (r < 0.04) return '';
  if (r < 0.07) return null;
  if (r < 0.09) return '   ';
  const base = pick(baseNames);
  if (r < 0.15) return base.toUpperCase(); // case-variant duplicate
  if (r < 0.2) return `${base} Ltd`;
  if (r < 0.23)
    return `${base} International Holdings and Subsidiary Operating Companies of the Greater Metropolitan Region Group Number ${i}`;
  if (r < 0.27) return `  ${base}  `; // untrimmed
  return chance(0.5) ? base : `${base} ${i}`;
}

function variedMemberCount() {
  const r = rand();
  if (r < 0.06) return null;
  if (r < 0.1) return -1;
  if (r < 0.18) return String(Math.floor(rand() * 500)); // numeric string
  if (r < 0.2) return 'n/a';
  if (r < 0.22) return 12.5;
  return Math.floor(rand() * 500);
}

function variedOwner(name) {
  const r = rand();
  if (r < 0.06) return undefined; // missing owner
  if (r < 0.08) return {}; // owner without email
  if (r < 0.12) return { email: pick(['not-an-email', 'ops@', '@example.com', 'owner at example.com']) };
  if (r < 0.15) return { email: `  OPS@${slug(name ?? 'org').toUpperCase()}.EXAMPLE ` };
  return { email: `${pick(['ops', 'admin', 'hq', 'info', 'owner'])}@${slug(name ?? 'org')}.${pick(domains)}` };
}

function variedCreatedAt() {
  const start = Date.UTC(2019, 0, 1);
  const end = Date.UTC(2025, 11, 31);
  const ms = Math.floor(start + rand() * (end - start));
  const r = rand();
  if (r < 0.05) return 'not a date';
  if (r < 0.07) return null;
  if (r < 0.2) return ms; // epoch milliseconds
  if (r < 0.23) return new Date(ms).toISOString().slice(0, 10); // date only
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

const records = [...original];
let nextId = 100;
for (let i = records.length; i < TOTAL; i++) {
  const name = variedName(i);
  const record = {
    // ~4% of generated records reuse an existing id, like the two id 42 rows.
    id: chance(0.04) ? pick(records).id : nextId++,
    name,
    status: pick(statuses),
    memberCount: variedMemberCount(),
    owner: variedOwner(typeof name === 'string' ? name.trim() : null),
    createdAt: variedCreatedAt(),
  };
  if (record.owner === undefined) delete record.owner;
  records.push(record);
}

const out = resolve(dirname(fileURLToPath(import.meta.url)), '../public/data/organisations.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(records, null, 2) + '\n', 'utf8');
console.log(`Wrote ${records.length} records to ${out}`);
