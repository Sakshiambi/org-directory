import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { TranslatePipe } from '../../i18n/translate.pipe';
import { TranslationService } from '../../i18n/translation.service';
import { STATUS_FILTERS } from '../organisation.model';
import { OrganisationsStore } from '../organisations-store';
import {
  DirectoryQuery,
  SortField,
  StatusFilter,
  applyQuery,
  hasActiveFilters,
  nextSort,
  parseQuery,
  toQueryParams,
} from './directory-query';
import { OrganisationTable } from './organisation-table';

const SEARCH_DEBOUNCE_MS = 300;

type View = 'loading' | 'error' | 'empty' | 'list';

@Component({
  selector: 'app-directory-page',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe, OrganisationTable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './directory-page.html',
  styleUrl: './directory-page.css',
})
export class DirectoryPage {
  protected readonly store = inject(OrganisationsStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly translations = inject(TranslationService);

  protected readonly statusOptions = STATUS_FILTERS;

  /** The URL is the single source of truth for search, filter and sort. */
  private readonly queryParams = toSignal(this.route.queryParamMap, { requireSync: true });
  protected readonly query = computed(() => parseQuery(this.queryParams()));
  protected readonly filtersActive = computed(() => hasActiveFilters(this.query()));

  protected readonly searchControl = new FormControl('', { nonNullable: true });

  private readonly collator = computed(
    () => new Intl.Collator(this.translations.lang(), { sensitivity: 'base', numeric: true }),
  );
  protected readonly rows = computed(() => applyQuery(this.store.organisations(), this.query(), this.collator()));

  protected readonly view = computed<View>(() => {
    const status = this.store.status();
    if (status === 'error') return 'error';
    if (status === 'loading' && this.store.loadedCount() === 0) return 'loading';
    if (status === 'complete' && this.store.loadedCount() === 0) return 'empty';
    return 'list';
  });

  protected readonly missingCount = computed(() =>
    Math.max(0, (this.store.totalCount() ?? 0) - this.store.loadedCount()),
  );

  private readonly now = signal(Date.now());
  protected readonly secondsUntilNextBatch = computed(() => {
    const until = this.store.waitingUntil();
    return until === null ? null : Math.max(1, Math.ceil((until - this.now()) / 1000));
  });

  constructor() {
    this.store.load();

    // URL -> input, e.g. when the page opens from a shared link or on back/forward.
    effect(() => {
      const q = this.query().q;
      if (this.searchControl.value !== q) this.searchControl.setValue(q, { emitEvent: false });
    });

    // Input -> URL, debounced so typing does not rewrite the URL on every key.
    this.searchControl.valueChanges
      .pipe(debounceTime(SEARCH_DEBOUNCE_MS), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((q) => this.updateQuery({ q }, { replaceUrl: true }));

    // Tick once a second, only while we are waiting for the rate limit, to drive the countdown.
    effect((onCleanup) => {
      if (this.store.waitingUntil() === null) return;
      this.now.set(Date.now());
      const timer = setInterval(() => this.now.set(Date.now()), 1000);
      onCleanup(() => clearInterval(timer));
    });
  }

  protected onStatusChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.updateQuery({ status: value === '' ? null : (value as StatusFilter) });
  }

  protected onSortChange(field: SortField): void {
    this.updateQuery(nextSort(this.query(), field));
  }

  protected clearFilters(): void {
    this.searchControl.setValue('', { emitEvent: false });
    this.updateQuery({ q: '', status: null });
  }

  protected retry(): void {
    this.store.load();
  }

  private updateQuery(patch: Partial<DirectoryQuery>, options: { replaceUrl?: boolean } = {}): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: toQueryParams({ ...this.query(), ...patch }),
      replaceUrl: options.replaceUrl ?? false,
    });
  }
}
