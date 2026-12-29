import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { API_ORGANISATIONS_URL } from '../mock-api/mock-organisations-backend';
import { NewOrganisation } from './organisation.model';

export const API_PAGE_SIZE = 25;

export interface OrganisationPage {
  readonly data: readonly unknown[];
  readonly page: number;
  readonly total: number;
}

export class MalformedResponseError extends Error {
  constructor() {
    super('The organisations API returned an unexpected response.');
  }
}

/** Thin HTTP layer. Records stay `unknown` here; normalise.ts is the only place that interprets them. */
@Injectable({ providedIn: 'root' })
export class OrganisationsApi {
  private readonly http = inject(HttpClient);

  getPage(page: number): Observable<OrganisationPage> {
    const params = new HttpParams().set('page', page).set('pageSize', API_PAGE_SIZE);
    return this.http.get<unknown>(API_ORGANISATIONS_URL, { params }).pipe(map(parsePage));
  }

  create(input: NewOrganisation): Observable<unknown> {
    return this.http.post<unknown>(API_ORGANISATIONS_URL, input);
  }
}

function parsePage(body: unknown): OrganisationPage {
  if (typeof body !== 'object' || body === null) throw new MalformedResponseError();
  const { data, page, total } = body as Record<string, unknown>;
  if (!Array.isArray(data) || typeof page !== 'number' || typeof total !== 'number') {
    throw new MalformedResponseError();
  }
  return { data, page, total };
}
