import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { MOCK_API_CONFIG, MockApiConfig, mockApiInterceptor } from '../mock-api/mock-organisations-backend';
import { OrganisationsStore, RATE_LIMIT } from './organisations-store';

const FIXTURE = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, name: `Org ${i + 1}`, status: 'active' }));

function setup(random: () => number) {
  const config: MockApiConfig = {
    fixtureUrl: 'data/organisations.json',
    maxPageSize: 25,
    rateLimit: { maxRequests: 100, windowMs: 60_000 },
    latencyMs: { min: 0, max: 0 },
    listFailureRate: 0.5,
    random,
    now: Date.now,
  };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([mockApiInterceptor])),
      provideHttpClientTesting(),
      { provide: MOCK_API_CONFIG, useValue: config },
      { provide: RATE_LIMIT, useValue: { maxRequests: 100, windowMs: 60_000 } },
    ],
  });
  const store = TestBed.inject(OrganisationsStore);
  const http = TestBed.inject(HttpTestingController);
  return { store, http };
}

async function flushFixture(http: HttpTestingController) {
  await vi.waitFor(() => http.expectOne('data/organisations.json').flush(FIXTURE));
}

describe('OrganisationsStore', () => {
  it('loads every page (25 per request) until complete', async () => {
    const { store, http } = setup(() => 0.9); // never fails
    store.load();
    expect(store.status()).toBe('loading');
    await flushFixture(http);
    await vi.waitFor(() => expect(store.status()).toBe('complete'));
    expect(store.loadedCount()).toBe(60);
    expect(store.totalCount()).toBe(60);
  });

  it('shows the error state when the first page fails twice', async () => {
    const { store, http } = setup(() => 0.1); // always fails
    store.load();
    await flushFixture(http);
    await vi.waitFor(() => expect(store.status()).toBe('error'));
    expect(store.loadedCount()).toBe(0);
  });

  it('keeps loaded rows when a later page fails', async () => {
    // Each request draws twice: latency, then the failure roll.
    const rolls = [0.9, 0.9, 0.9, 0.1, 0.9, 0.1];
    const { store, http } = setup(() => rolls.shift() ?? 0.9);
    store.load();
    await flushFixture(http);
    await vi.waitFor(() => expect(store.status()).toBe('partialError'));
    expect(store.loadedCount()).toBe(25);

    store.load(); // retry resumes from page 2
    await vi.waitFor(() => expect(store.status()).toBe('complete'));
    expect(store.loadedCount()).toBe(60);
  });

  it('checks name uniqueness case-insensitively', async () => {
    const { store, http } = setup(() => 0.9);
    store.load();
    await flushFixture(http);
    await vi.waitFor(() => expect(store.status()).toBe('complete'));
    expect(store.isNameTaken('  ORG 1 ')).toBe(true);
    expect(store.isNameTaken('Org 999')).toBe(false);
  });
});
