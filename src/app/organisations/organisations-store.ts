import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SlidingWindowRateLimiter } from '../core/rate-limiter';
import { normaliseOrganisations, uniquenessKey } from './normalise';
import { NewOrganisation, Organisation } from './organisation.model';
import { API_PAGE_SIZE, OrganisationsApi } from './organisations-api';

export type LoadStatus =
  /** Nothing yet; first page in flight. */
  | 'loading'
  /** Some pages loaded, more on the way (possibly waiting for the rate limit). */
  | 'partial'
  /** Every page loaded. */
  | 'complete'
  /** First page failed: nothing to show. */
  | 'error'
  /** Some pages loaded, then a page failed twice: show what we have plus a retry. */
  | 'partialError';

export const RATE_LIMIT = new InjectionToken('RATE_LIMIT', {
  providedIn: 'root',
  // Mirrors the API (5 req/min) with a small margin so clock skew never costs a 429.
  factory: () => ({ maxRequests: 5, windowMs: 60_000 + 500 }),
});

const ATTEMPTS_PER_PAGE = 2;

/**
 * Holds every organisation for the app. Provided in root so going to the
 * create form and back does not spend more of the rate limit.
 *
 * Conflict 1 (see DECISIONS.md): ops want one page, the API gives 25 records
 * per request at 5 requests per minute. We fetch pages one after another in the
 * background, as fast as the limit allows, and show rows as they arrive.
 */
@Injectable({ providedIn: 'root' })
export class OrganisationsStore {
  private readonly api = inject(OrganisationsApi);
  private readonly limitConfig = inject(RATE_LIMIT);
  private readonly limiter = new SlidingWindowRateLimiter(
    this.limitConfig.maxRequests,
    this.limitConfig.windowMs,
  );

  private readonly rawRecords = signal<readonly unknown[]>([]);
  private readonly createdRecords = signal<readonly unknown[]>([]);
  private readonly pagesLoaded = signal(0);
  private readonly totalFromApi = signal<number | null>(null);
  private readonly _status = signal<LoadStatus>('loading');
  /** Epoch ms when the next request will go out, if we are waiting for the rate limit. */
  private readonly _waitingUntil = signal<number | null>(null);
  private running = false;
  private destroyed = false;

  private readonly _lastCreated = signal<Organisation | null>(null);

  readonly status = this._status.asReadonly();
  readonly waitingUntil = this._waitingUntil.asReadonly();
  /** The organisation just added via the form, so the list can confirm it. */
  readonly lastCreated = this._lastCreated.asReadonly();

  readonly organisations = computed<Organisation[]>(() =>
    normaliseOrganisations([...this.rawRecords(), ...this.createdRecords()]),
  );
  readonly loadedCount = computed(() => this.organisations().length);
  readonly totalCount = computed(() => {
    const total = this.totalFromApi();
    return total === null ? null : Math.max(total, this.loadedCount());
  });
  readonly isComplete = computed(() => this._status() === 'complete');

  private readonly takenNames = computed(
    () => new Set(this.organisations().flatMap((o) => (o.name === null ? [] : [uniquenessKey(o.name)]))),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  /** Starts loading, or resumes after a failure. Safe to call repeatedly. */
  load(): void {
    if (this.running || this._status() === 'complete') return;
    void this.loadRemainingPages();
  }

  /** Checks names we have loaded. The server re-checks on submit, since we may not have every page yet. */
  isNameTaken(name: string): boolean {
    return this.takenNames().has(uniquenessKey(name));
  }

  /** Throws the HttpErrorResponse on failure (409 = duplicate name) so the form can show it. */
  async create(input: NewOrganisation): Promise<Organisation> {
    const record = await firstValueFrom(this.api.create(input));
    this.createdRecords.update((list) => [...list, record]);
    this.totalFromApi.update((total) => (total === null ? null : total + 1));
    const id = idOf(record);
    const created = this.organisations().find((o) => o.id === id) ?? this.organisations().at(-1)!;
    this._lastCreated.set(created);
    return created;
  }

  clearLastCreated(): void {
    this._lastCreated.set(null);
  }

  private async loadRemainingPages(): Promise<void> {
    this.running = true;
    if (this.pagesLoaded() === 0) this._status.set('loading');
    else this._status.set('partial');

    try {
      while (!this.destroyed && !this.allPagesLoaded()) {
        const page = this.pagesLoaded() + 1;
        const ok = await this.fetchPageWithRetry(page);
        if (!ok) {
          this._status.set(this.pagesLoaded() === 0 ? 'error' : 'partialError');
          return;
        }
        if (!this.allPagesLoaded()) this._status.set('partial');
      }
      this._status.set('complete');
    } finally {
      this._waitingUntil.set(null);
      this.running = false;
    }
  }

  private allPagesLoaded(): boolean {
    const total = this.totalFromApi();
    return total !== null && this.pagesLoaded() >= Math.ceil(total / API_PAGE_SIZE);
  }

  private async fetchPageWithRetry(page: number): Promise<boolean> {
    let failures = 0;
    while (failures < ATTEMPTS_PER_PAGE && !this.destroyed) {
      await this.waitForSlot();
      this.limiter.recordRequest();
      try {
        const result = await firstValueFrom(this.api.getPage(page));
        this.acceptPage(result.data, result.total);
        return true;
      } catch (error) {
        if (error instanceof HttpErrorResponse && error.status === 429) {
          // Not our fault and not a real failure: wait as told, do not count it.
          this.limiter.blockFor(retryAfterMs(error));
          continue;
        }
        failures++;
      }
    }
    return false;
  }

  private acceptPage(data: readonly unknown[], total: number): void {
    // Records created in this session can show up again in the last page.
    const createdIds = new Set(this.createdRecords().map(idOf).filter((id) => id !== null));
    const fresh = data.filter((r) => {
      const id = idOf(r);
      return id === null || !createdIds.has(id);
    });
    this.rawRecords.update((list) => [...list, ...fresh]);
    this.pagesLoaded.update((n) => n + 1);
    // The server total already includes records created in this session.
    this.totalFromApi.set(total);
  }

  private async waitForSlot(): Promise<void> {
    const wait = this.limiter.msUntilNextSlot();
    if (wait <= 0) return;
    this._waitingUntil.set(Date.now() + wait);
    await new Promise((resolve) => setTimeout(resolve, wait));
    this._waitingUntil.set(null);
  }
}

function idOf(record: unknown): number | null {
  const id = (record as { id?: unknown } | null)?.id;
  return typeof id === 'number' ? id : null;
}

function retryAfterMs(error: HttpErrorResponse): number {
  const seconds = Number(error.headers.get('Retry-After'));
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 60_000;
}
