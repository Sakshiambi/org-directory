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
import { toSignal } from '@angular/core/rxjs-interop';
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

  /**
   * updateOn: 'blur' means values, validity and therefore error messages
   * change when the user leaves a field, not on every keystroke (FR3).
   */
  protected readonly form = this.fb.group(
    {
      name: this.fb.control('', [
        requiredTrimmed,
        trimmedLength(NAME_MIN, NAME_MAX),
        uniqueName((name) => this.store.isNameTaken(name) || this.serverRejectedNames.has(uniquenessKey(name))),
      ]),
      status: this.fb.control<KnownStatus | null>(null, Validators.required),
      ownerEmail: this.fb.control('', [requiredTrimmed, email]),
      memberCount: this.fb.control<number | null>(null, [Validators.min(0), integer]),
    },
    { updateOn: 'blur' },
  );

  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly serverError = signal(false);

  /** Bridges reactive-form events into signals so the computeds below react to them. */
  private readonly formEvent = toSignal(this.form.events);
  private readonly errorsVersion = signal(0);

  protected readonly errors = computed<Partial<Record<FieldName, string>>>(() => {
    this.formEvent();
    this.errorsVersion();
    const submitted = this.submitted();
    const result: Partial<Record<FieldName, string>> = {};
    for (const field of FIELDS) {
      const control = this.form.controls[field];
      if (control.errors && (control.touched || submitted)) {
        result[field] = this.messageFor(field, control.errors);
      }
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
    this.serverError.set(false);
    this.form.markAllAsTouched();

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
        this.errorsVersion.update((v) => v + 1);
        this.focusSummary();
      } else {
        this.serverError.set(true);
      }
    } finally {
      this.saving.set(false);
    }
  }

  protected focusField(id: string): void {
    document.getElementById(id)?.focus();
  }

  protected describedBy(field: FieldName, hasHint: boolean): string | null {
    const ids = [hasHint ? `${FIELD_IDS[field]}-hint` : null, this.errors()[field] ? `${FIELD_IDS[field]}-error` : null];
    return ids.filter(Boolean).join(' ') || null;
  }

  private focusSummary(): void {
    afterNextRender(() => this.summaryEl()?.nativeElement.focus(), { injector: this.injector });
  }

  private messageFor(field: FieldName, errors: ValidationErrors): string {
    const key = Object.keys(errors)[0]!;
    return this.translations.t(`errors.${field}.${key}`, { min: NAME_MIN, max: NAME_MAX });
  }
}
