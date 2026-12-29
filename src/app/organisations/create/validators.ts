import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { isValidEmail } from '../normalise';

/** Like Validators.required, but "   " counts as empty. */
export const requiredTrimmed: ValidatorFn = (control) =>
  typeof control.value === 'string' && control.value.trim() === '' ? { required: true } : null;

/** Length rules on the trimmed value, since that is what we save. */
export function trimmedLength(min: number, max: number): ValidatorFn {
  return (control) => {
    if (typeof control.value !== 'string' || control.value.trim() === '') return null;
    const length = control.value.trim().length;
    if (length < min) return { minlength: { requiredLength: min, actualLength: length } };
    if (length > max) return { maxlength: { requiredLength: max, actualLength: length } };
    return null;
  };
}

/**
 * Same email rule the data normaliser uses, so a value we accept here is never
 * flagged as invalid in the list. (Validators.email accepts "a@b", with no domain dot.)
 */
export const email: ValidatorFn = (control) => {
  const value = typeof control.value === 'string' ? control.value.trim() : '';
  return value === '' || isValidEmail(value) ? null : { email: true };
};

export const integer: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  control.value === null || control.value === '' || Number.isInteger(control.value) ? null : { integer: true };

export function uniqueName(isTaken: (name: string) => boolean): ValidatorFn {
  return (control) =>
    typeof control.value === 'string' && control.value.trim() !== '' && isTaken(control.value)
      ? { duplicate: true }
      : null;
}
