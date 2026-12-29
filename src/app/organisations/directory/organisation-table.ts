import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '../../i18n/translate.pipe';
import { TranslationService } from '../../i18n/translation.service';
import { Organisation } from '../organisation.model';
import { StatusBadge } from '../status-badge/status-badge';
import { SortDirection, SortField } from './directory-query';

/** Presentational: renders rows it is given and reports sort clicks. No data fetching here. */
@Component({
  selector: 'app-organisation-table',
  imports: [StatusBadge, TranslatePipe, DatePipe, DecimalPipe, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './organisation-table.html',
  styleUrl: './organisation-table.css',
})
export class OrganisationTable {
  private readonly translations = inject(TranslationService);

  readonly rows = input.required<readonly Organisation[]>();
  readonly sort = input.required<SortField>();
  readonly dir = input.required<SortDirection>();
  readonly sortChange = output<SortField>();

  protected readonly caption = computed(() =>
    this.translations.t('table.caption', {
      column: this.translations.t(this.sort() === 'name' ? 'table.columns.name' : 'table.columns.created'),
      direction: this.translations.t(this.dir() === 'asc' ? 'table.ascending' : 'table.descending'),
    }),
  );

  protected ariaSort(field: SortField): 'ascending' | 'descending' | null {
    if (this.sort() !== field) return null;
    return this.dir() === 'asc' ? 'ascending' : 'descending';
  }
}
