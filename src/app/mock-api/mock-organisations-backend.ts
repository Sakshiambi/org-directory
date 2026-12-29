import {
  HttpErrorResponse,
  HttpEvent,
  HttpHandlerFn,
  HttpHeaders,
  HttpInterceptorFn,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { Injectable, InjectionToken, inject } from '@angular/core';
import { uniquenessKey } from '../organisations/normalise';
import { Observable, defer, map, mergeMap, shareReplay, throwError, timer } from 'rxjs';

/**
 * A fake API standing in for the real one. It behaves like the API in the
 * brief: max 25 records per request, 5 requests per minute, 400–900 ms
 * latency and ~15% random failures on the list endpoint.
 */
export interface MockApiConfig {
  readonly fixtureUrl: string;
  readonly maxPageSize: number;
  readonly rateLimit: { readonly maxRequests: number; readonly windowMs: number };
  readonly latencyMs: { readonly min: number; readonly max: number };
  readonly listFailureRate: number;
  readonly random: () => number;
  readonly now: () => number;
}

export const MOCK_API_CONFIG = new InjectionToken<MockApiConfig>('MOCK_API_CONFIG', {
  providedIn: 'root',
  factory: () => ({
    fixtureUrl: 'data/organisations.json',
    maxPageSize: 25,
    rateLimit: { maxRequests: 5, windowMs: 60_000 },
    latencyMs: { min: 400, max: 900 },
    listFailureRate: 0.15,
    random: Math.random,
    now: Date.now,
  }),
});

export const API_ORGANISATIONS_URL = 'api/organisations';

@Injectable({ providedIn: 'root' })
export class MockOrganisationsBackend {
  private readonly config = inject(MOCK_API_CONFIG);
  private fixture$: Observable<unknown[]> | null = null;
  private readonly created: Record<string, unknown>[] = [];
  private requestLog: number[] = [];

  handle(req: HttpRequest<unknown>, next: HttpHandlerFn): Observable<HttpEvent<unknown>> {
    const fixture$ = this.loadFixture(next);
    if (req.method === 'GET') {
      return this.respond((records) => this.list(req, records), fixture$, { listCall: true });
    }
    if (req.method === 'POST') {
      // Assumption (DECISIONS.md): the 5/min limit and the random failures apply to the list call only.
      return this.respond((records) => this.create(req.body, records), fixture$, { listCall: false });
    }
    return throwError(() => new HttpErrorResponse({ status: 405, url: req.url }));
  }

  private respond(
    handler: (records: readonly unknown[]) => HttpResponse<unknown>,
    fixture$: Observable<unknown[]>,
    { listCall }: { listCall: boolean },
  ): Observable<HttpEvent<unknown>> {
    return defer(() => {
      const limited = listCall ? this.checkRateLimit() : null;
      const { min, max } = this.config.latencyMs;
      const latency = min + this.config.random() * (max - min);
      return fixture$.pipe(
        mergeMap((records) => timer(latency).pipe(map(() => records))),
        map((records) => {
          if (limited !== null) {
            throw new HttpErrorResponse({
              status: 429,
              statusText: 'Too Many Requests',
              headers: new HttpHeaders({ 'Retry-After': String(Math.ceil(limited / 1000)) }),
            });
          }
          if (listCall && this.config.random() < this.config.listFailureRate) {
            throw new HttpErrorResponse({ status: 503, statusText: 'Service Unavailable' });
          }
          return handler([...records, ...this.created]);
        }),
      );
    });
  }

  /** Returns ms until the caller may retry, or null if the request is allowed. */
  private checkRateLimit(): number | null {
    const now = this.config.now();
    const { maxRequests, windowMs } = this.config.rateLimit;
    this.requestLog = this.requestLog.filter((t) => t > now - windowMs);
    if (this.requestLog.length >= maxRequests) {
      return this.requestLog[0]! + windowMs - now;
    }
    this.requestLog.push(now);
    return null;
  }

  private list(req: HttpRequest<unknown>, records: readonly unknown[]): HttpResponse<unknown> {
    const page = Number(req.params.get('page') ?? '1');
    const pageSize = Number(req.params.get('pageSize') ?? String(this.config.maxPageSize));
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1) {
      throw new HttpErrorResponse({ status: 400, statusText: 'Bad Request' });
    }
    if (pageSize > this.config.maxPageSize) {
      throw new HttpErrorResponse({ status: 400, statusText: `pageSize must be <= ${this.config.maxPageSize}` });
    }
    const start = (page - 1) * pageSize;
    return new HttpResponse({
      status: 200,
      body: { data: records.slice(start, start + pageSize), page, pageSize, total: records.length },
    });
  }

  private create(body: unknown, records: readonly unknown[]): HttpResponse<unknown> {
    const input = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
    const name = typeof input['name'] === 'string' ? input['name'].trim() : '';
    if (name.length < 3 || name.length > 80) {
      throw new HttpErrorResponse({ status: 422, error: { field: 'name', code: 'length' } });
    }
    const key = uniquenessKey(name);
    const taken = records.some((r) => {
      const existing = (r as { name?: unknown } | null)?.name;
      return typeof existing === 'string' && uniquenessKey(existing) === key;
    });
    if (taken) {
      throw new HttpErrorResponse({ status: 409, error: { field: 'name', code: 'duplicate' } });
    }
    const ids = records
      .map((r) => (r as { id?: unknown }).id)
      .filter((id): id is number => typeof id === 'number');
    const record = {
      ...input,
      id: Math.max(0, ...ids) + 1,
      name,
      createdAt: new Date(this.config.now()).toISOString(),
    };
    this.created.push(record);
    return new HttpResponse({ status: 201, body: record });
  }

  private loadFixture(next: HttpHandlerFn): Observable<unknown[]> {
    this.fixture$ ??= next(new HttpRequest('GET', this.config.fixtureUrl)).pipe(
      mergeMap((event) => (event instanceof HttpResponse ? [event.body] : [])),
      map((body) => (Array.isArray(body) ? (body as unknown[]) : [])),
      shareReplay(1),
    );
    return this.fixture$;
  }
}

export const mockApiInterceptor: HttpInterceptorFn = (req, next) => {
  const path = req.url.split('?')[0];
  if (path === API_ORGANISATIONS_URL) {
    return inject(MockOrganisationsBackend).handle(req, next);
  }
  return next(req);
};
