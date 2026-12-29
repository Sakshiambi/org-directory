import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslationService } from '../../i18n/translation.service';
import { OrganisationStatus } from '../organisation.model';

/**
 * Conflict 2 (see DECISIONS.md): the designer's dot stays, but it is decorative
 * (aria-hidden) and always sits next to a text label. Colour is never the only
 * signal; "unknown" also gets a different shape (a ring) so it reads in greyscale.
 */
@Component({
  selector: 'app-status-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span [class]="'status status--' + status()">
      <span class="status__dot" aria-hidden="true"></span>
      <span class="status__label">{{ label() }}</span>
    </span>
  `,
  styles: `
    .status {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      white-space: nowrap;
      font-size: var(--font-size-sm);
    }
    .status__dot {
      flex: none;
      inline-size: var(--dot-size);
      block-size: var(--dot-size);
      border-radius: var(--radius-pill);
      background: var(--dot-colour);
      border: var(--border-width) solid var(--dot-colour);
    }
    .status--active { --dot-colour: var(--color-status-active); }
    .status--inactive { --dot-colour: var(--color-status-inactive); }
    .status--suspended { --dot-colour: var(--color-status-suspended); }
    .status--unknown { --dot-colour: var(--color-status-unknown); }
    .status--unknown .status__dot { background: transparent; border-width: var(--border-width-thick); }
    .status--unknown .status__label { font-style: italic; }
  `,
})
export class StatusBadge {
  private readonly translations = inject(TranslationService);

  readonly status = input.required<OrganisationStatus>();
  /** Original value for unrecognised statuses, e.g. "actve", so ops can see what is stored. */
  readonly raw = input<string | null>(null);

  protected readonly label = computed(() => {
    const raw = this.raw();
    return this.status() === 'unknown' && raw
      ? this.translations.t('status.unknownWithRaw', { raw })
      : this.translations.t(`status.${this.status()}`);
  });
}
