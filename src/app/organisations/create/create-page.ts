import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../i18n/translate.pipe';
import { TranslationService } from '../../i18n/translation.service';
import { uniquenessKey } from '../normalise';
import { KNOWN_STATUSES, KnownStatus } from '../organisation.model';
import { OrganisationsStore } from '../organisations-store';
import { email, integer, requiredTrimmed, trimmedLength, uniqueName } from './validators';

const NAME_MIN = 3;
const NAME_MAX = 80;

type FieldName = 'name' | 'status' | 'ownerEmail' | 'memberCount';
const FIELDS: readonly FieldName[] = ['name', 'status', 'ownerEmail', 'memberCount'];

export const FIELD_IDS: Record<FieldName, string> = {
  name: 'org-name',
  status: 'org-status',
  ownerEmail: 'org-owner-email',
  memberCount: 'org-member-count',
};

@Component({
  selector: 'app-create-page',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './create-page.html',
  styleUrl: './create-page.css',
})
export class CreatePage {
  protected readonly store = inject(OrganisationsStore);
  private readonly router = inject(Router);
  private readonly translations = inject(TranslationService);
  private readonly injector = inject(Injector);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly statuses = KNOWN_STATUSES;
  protected readonly ids = FIELD_IDS;
  protected readonly limits = { min: NAME_MIN, max: NAME_MAX };

  /** Names the server rejected as duplicates that we had not loaded yet. */
  private readonly serverRejectedNames = new Set<string>();

  protected readonly form = this.fb.group({
    name: this.fb.control('', [
      requiredTrimmed,
      trimmedLength(NAME_MIN, NAME_MAX),
      uniqueName((name) => this.store.isNameTaken(name) || this.serverRejectedNames.has(uniquenessKey(name))),
    ]),
    status: this.fb.control<KnownStatus | null>(null, Validators.required),
    ownerEmail: this.fb.control('', [requiredTrimmed, email]),
    memberCount: this.fb.control<number | null>(null, [Validators.min(0), integer]),
  });

  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  /** Translation key of a save failure that is not tied to a field, or null. */
  protected readonly serverError = signal<string | null>(null);

  /**
   * FR3: errors appear when the user leaves a field, not on every keystroke.
   * Values still update per keystroke (default updateOn: 'change'); what is
   * delayed is *showing* the errors: a field's errors are copied here on blur
   * and on submit. (updateOn: 'blur' was rejected: Angular does not flush
   * blur-pending values on submit, so pressing Enter in a field sent the old value.)
   */
  private readonly shownErrors = signal<Partial<Record<FieldName, ValidationErrors>>>({});

  protected readonly errors = computed(() => {
    const shown = this.shownErrors();
    const result: Partial<Record<FieldName, string>> = {};
    for (const field of FIELDS) {
      const errors = shown[field];
      if (errors) result[field] = this.messageFor(field, errors);
    }
    return result;
  });

  protected readonly summary = computed(() => {
    if (!this.submitted()) return [];
    const errors = this.errors();
    return FIELDS.flatMap((field) => (errors[field] ? [{ field, id: FIELD_IDS[field], message: errors[field] }] : []));
  });

  private readonly summaryEl = viewChild<ElementRef<HTMLElement>>('summaryBox');

  constructor() {
    // Someone may open #/new directly: load data so the uniqueness check has names to compare.
    this.store.load();
  }

  protected async submit(): Promise<void> {
    if (this.saving()) return;
    this.submitted.set(true);
    this.serverError.set(null);
    this.form.markAllAsTouched();
    this.revealErrors(FIELDS);

    if (this.form.invalid) {
      this.focusSummary();
      return;
    }

    const value = this.form.getRawValue();
    this.saving.set(true);
    try {
      await this.store.create({
        name: value.name.trim(),
        status: value.status!,
        owner: { email: value.ownerEmail.trim() },
        memberCount: value.memberCount,
      });
      await this.router.navigate(['/']);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 409) {
        this.serverRejectedNames.add(uniquenessKey(value.name));
        this.form.controls.name.updateValueAndValidity();
        this.revealErrors(['name']);
        this.focusSummary();
      } else {
        this.serverError.set(
          error instanceof HttpErrorResponse && error.status === 429 ? 'create.rateLimited' : 'create.serverError',
        );
      }
    } finally {
      this.saving.set(false);
    }
  }

  protected onBlur(field: FieldName): void {
    this.revealErrors([field]);
  }

  protected focusField(id: string): void {
    document.getElementById(id)?.focus();
  }

  protected describedBy(field: FieldName, hasHint: boolean): string | null {
    const ids = [hasHint ? `${FIELD_IDS[field]}-hint` : null, this.errors()[field] ? `${FIELD_IDS[field]}-error` : null];
    return ids.filter(Boolean).join(' ') || null;
  }

  private revealErrors(fields: readonly FieldName[]): void {
    this.shownErrors.update((current) => {
      const next = { ...current };
      for (const field of fields) {
        const errors = this.form.controls[field].errors;
        if (errors) next[field] = errors;
        else delete next[field];
      }
      return next;
    });
  }

  private focusSummary(): void {
    afterNextRender(() => this.summaryEl()?.nativeElement.focus(), { injector: this.injector });
  }

  private messageFor(field: FieldName, errors: ValidationErrors): string {
    const key = Object.keys(errors)[0]!;
    return this.translations.t(`errors.${field}.${key}`, { min: NAME_MIN, max: NAME_MAX });
  }
}
