import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TranslationService } from '../../i18n/translation.service';
import { OrganisationsStore } from '../organisations-store';
import { CreatePage, FIELD_IDS } from './create-page';

describe('CreatePage', () => {
  let fixture: ComponentFixture<CreatePage>;
  let el: HTMLElement;
  const create = vi.fn();

  beforeEach(async () => {
    create.mockReset();
    TestBed.configureTestingModule({
      imports: [CreatePage],
      providers: [
        provideRouter([]),
        // Return the key so tests assert on which message, not its wording.
        { provide: TranslationService, useValue: { t: (key: string) => key, lang: signal('en') } },
        {
          provide: OrganisationsStore,
          useValue: {
            load: vi.fn(),
            isComplete: signal(true),
            isNameTaken: (name: string) => name.trim().toLowerCase() === 'northwind traders',
            create,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(CreatePage);
    el = fixture.nativeElement;
    await fixture.whenStable();
  });

  const input = (field: keyof typeof FIELD_IDS) => el.querySelector<HTMLInputElement>(`#${FIELD_IDS[field]}`)!;
  const errorText = (field: keyof typeof FIELD_IDS) =>
    el.querySelector(`#${FIELD_IDS[field]}-error`)?.textContent?.trim() ?? null;

  async function type(field: keyof typeof FIELD_IDS, value: string, blur = true) {
    const target = input(field);
    target.value = value;
    target.dispatchEvent(new Event('input'));
    if (blur) target.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
  }

  async function submit() {
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  }

  it('does not show errors while typing, only after leaving the field', async () => {
    await type('name', 'ab', false);
    expect(errorText('name')).toBeNull();
    input('name').dispatchEvent(new Event('blur'));
    await fixture.whenStable();
    expect(errorText('name')).toBe('errors.name.minlength');
    expect(input('name').getAttribute('aria-invalid')).toBe('true');
  });

  it('flags duplicate names case-insensitively', async () => {
    await type('name', '  NORTHWIND traders ');
    expect(errorText('name')).toBe('errors.name.duplicate');
  });

  it('shows an error summary on submit instead of relying on the button', async () => {
    await submit();
    const items = [...el.querySelectorAll('[role="alert"] li')].map((li) => li.textContent?.trim());
    expect(items).toEqual(['errors.name.required', 'errors.status.required', 'errors.ownerEmail.required']);
    expect(create).not.toHaveBeenCalled();
  });

  it('uses the latest value when the user presses Enter without leaving the field', async () => {
    create.mockResolvedValue({});
    await type('name', 'Brand New Org');
    const select = el.querySelector<HTMLSelectElement>(`#${FIELD_IDS.status}`)!;
    select.selectedIndex = 1;
    select.dispatchEvent(new Event('change'));
    await type('ownerEmail', 'ops@new.example', false); // no blur
    await submit();
    await vi.waitFor(() => expect(create).toHaveBeenCalled());
    expect(errorText('ownerEmail')).toBeNull();
  });

  it('rejects negative and fractional member counts', async () => {
    await type('memberCount', '-1');
    expect(errorText('memberCount')).toBe('errors.memberCount.min');
    await type('memberCount', '2.5');
    expect(errorText('memberCount')).toBe('errors.memberCount.integer');
  });

  it('submits trimmed values and shows the server duplicate error', async () => {
    create.mockRejectedValue(new HttpErrorResponse({ status: 409 }));
    await type('name', '  Brand New Org ');
    const select = el.querySelector<HTMLSelectElement>(`#${FIELD_IDS.status}`)!;
    select.selectedIndex = 1; // first real status after the placeholder
    select.dispatchEvent(new Event('change'));
    select.dispatchEvent(new Event('blur'));
    await type('ownerEmail', ' ops@new.example ');
    await submit();
    await vi.waitFor(() => expect(create).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith({
      name: 'Brand New Org',
      status: 'active',
      owner: { email: 'ops@new.example' },
      memberCount: null,
    });
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(errorText('name')).toBe('errors.name.duplicate');
    });
  });
});
