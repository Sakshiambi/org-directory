export const KNOWN_STATUSES = ['active', 'inactive', 'suspended'] as const;
export type KnownStatus = (typeof KNOWN_STATUSES)[number];

/** `unknown` covers null, empty and unrecognised values such as the typo "actve". */
export type OrganisationStatus = KnownStatus | 'unknown';

export const STATUS_FILTERS = [...KNOWN_STATUSES, 'unknown'] as const;

/** Problems found while normalising a raw record. Shown to ops, never silently fixed. */
export type DataIssue =
  | 'invalidId'
  | 'duplicateId'
  | 'missingName'
  | 'duplicateName'
  | 'unknownStatus'
  | 'invalidMemberCount'
  | 'missingOwner'
  | 'invalidOwnerEmail'
  | 'invalidCreatedAt';

/** The shape the UI works with. Every field is either valid or explicitly null. */
export interface Organisation {
  /** Unique, stable key for @for tracking. Source ids are NOT unique (two records share id 42). */
  readonly key: string;
  readonly id: number | null;
  /** Trimmed name, or null when the source was null/empty/whitespace. */
  readonly name: string | null;
  /** Name prepared for case- and accent-insensitive matching. Empty when there is no name. */
  readonly searchName: string;
  readonly status: OrganisationStatus;
  /** The original status text when it could not be mapped (e.g. "actve"), for display. */
  readonly rawStatus: string | null;
  readonly memberCount: number | null;
  readonly ownerEmail: string | null;
  /** Epoch milliseconds, or null when the source date was missing or unparseable. */
  readonly createdAt: number | null;
  readonly issues: readonly DataIssue[];
}

/** What the create form sends to the API. */
export interface NewOrganisation {
  name: string;
  status: KnownStatus;
  owner: { email: string };
  memberCount: number | null;
}
